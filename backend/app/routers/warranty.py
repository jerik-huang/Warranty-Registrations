"""
Warranty registration routes.

Public endpoints:
    POST /api/warranty-registrations  – Submit a warranty registration

Admin endpoints (require authentication):
    GET    /api/admin/warranties          – List registrations (paginated + filtered)
    GET    /api/admin/warranties/{id}     – Get registration detail
    POST   /api/admin/warranties          – Create a registration (admin)
    PUT    /api/admin/warranties/{id}     – Update a registration (admin)
    DELETE /api/admin/warranties/{id}     – Delete a registration (admin)
    GET    /api/admin/warranties/export   – Export (CSV/XLSX)
"""

import csv
import json
import re
from datetime import datetime
from io import BytesIO, StringIO
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.audit import record_audit
from app.auth import get_current_admin, get_current_user_optional
from app.database import get_db
from app.models import AdminUser, FormField, User, WarrantyRegistration
from app.rbac import require_permission
from app.ratelimit import rate_limit
from app.schemas import (
    WarrantyDetailOut,
    WarrantyListOut,
    WarrantyListResponse,
    WarrantySubmit,
    WarrantyUpdate,
)

router = APIRouter()

# Simple email regex – good enough for basic validation
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

# Phone regex – digits, spaces, hyphens, plus, parentheses
_PHONE_RE = re.compile(r"^[\d\s\-\+\(\)]+$")

# Fields that are stored in dedicated columns
_INDEPENDENT_COLUMN_KEYS = {
    "name",
    "email",
    "phone",
    "platform",
    "product",
    "sn_code",
}

# Mapping from field_key to model column name
_KEY_TO_COLUMN = {
    "name": "name",
    "email": "email",
    "phone": "phone",
    "platform": "platform_value",
    "product": "product_value",
    "sn_code": "sn_code",
}

# Reverse mapping: column name -> field_key (used when patching answers_json)
_COLUMN_TO_KEY = {v: k for k, v in _KEY_TO_COLUMN.items()}


def _apply_filters(query, keyword, platform, product, start_date, end_date):
    """Apply the shared keyword / platform / product / date-range filters."""
    if keyword:
        like_pattern = f"%{keyword}%"
        query = query.filter(
            or_(
                WarrantyRegistration.name.ilike(like_pattern),
                WarrantyRegistration.email.ilike(like_pattern),
                WarrantyRegistration.phone.ilike(like_pattern),
                WarrantyRegistration.sn_code.ilike(like_pattern),
            )
        )
    if platform:
        query = query.filter(WarrantyRegistration.platform_value == platform)
    if product:
        query = query.filter(WarrantyRegistration.product_value == product)
    if start_date:
        query = query.filter(WarrantyRegistration.created_at >= start_date)
    if end_date:
        query = query.filter(WarrantyRegistration.created_at <= end_date)
    return query


def _build_payload(db: Session, answers: dict):
    """
    Validate a submission's answers against the enabled form configuration and
    build the (column_values, answers_json) pair.

    Raises HTTPException (422) on validation failure. Does NOT check SN
    uniqueness (callers do that so they can exclude a record when updating).
    Returns a tuple (column_values, answers_json_list).
    """
    fields = (
        db.query(FormField)
        .filter(FormField.enabled == True)
        .order_by(FormField.sort_order)
        .all()
    )

    answers_json: list[dict] = []

    column_values: dict[str, Optional[str]] = {
        "name": None,
        "email": None,
        "phone": None,
        "platform_value": None,
        "product_value": None,
        "sn_code": None,
    }

    for field in fields:
        raw_value = answers.get(field.field_key)

        is_empty = (
            raw_value is None
            or (isinstance(raw_value, str) and raw_value.strip() == "")
            or (isinstance(raw_value, list) and len(raw_value) == 0)
        )

        if field.required and is_empty:
            raise HTTPException(
                status_code=422,
                detail=f"Field '{field.label}' is required",
            )

        if is_empty:
            continue

        value = raw_value

        if field.field_type == "email":
            if not isinstance(value, str) or not _EMAIL_RE.match(value):
                raise HTTPException(
                    status_code=422,
                    detail=f"Invalid email format for field '{field.label}'",
                )

        elif field.field_type == "phone":
            if not isinstance(value, str) or not _PHONE_RE.match(value):
                raise HTTPException(
                    status_code=422,
                    detail=f"Invalid phone format for field '{field.label}'",
                )

        elif field.field_type == "single_select":
            enabled_options = {o.option_value for o in field.options if o.enabled}
            if str(value) not in enabled_options:
                raise HTTPException(
                    status_code=422,
                    detail=f"Invalid option selected for field '{field.label}'",
                )

        elif field.field_type == "multi_select":
            if isinstance(value, str):
                value = [v.strip() for v in value.split(",") if v.strip()]
            if not isinstance(value, list):
                raise HTTPException(
                    status_code=422,
                    detail=f"Field '{field.label}' expects a list of values",
                )
            enabled_options = {o.option_value for o in field.options if o.enabled}
            for v in value:
                if str(v) not in enabled_options:
                    raise HTTPException(
                        status_code=422,
                        detail=f"Invalid option '{v}' for field '{field.label}'",
                    )

        display_value = None
        if field.field_type in ("single_select", "multi_select"):
            option_map = {
                o.option_value: o.option_label
                for o in field.options
                if o.enabled
            }
            if field.field_type == "single_select":
                display_value = option_map.get(str(value))
            else:
                display_value = ", ".join(
                    option_map.get(str(v), str(v)) for v in value
                )
        else:
            display_value = str(value)

        answers_json.append(
            {
                "key": field.field_key,
                "label": field.label,
                "value": value,
                "displayValue": display_value,
            }
        )

        if field.field_key in _KEY_TO_COLUMN:
            col_name = _KEY_TO_COLUMN[field.field_key]
            if field.field_type == "multi_select":
                column_values[col_name] = json.dumps(value)
            else:
                column_values[col_name] = str(value)

    return column_values, answers_json


def _sn_conflict(db: Session, sn_code: str, exclude_id: Optional[int] = None):
    """Return a conflicting registration for the given SN code, if any."""
    if not sn_code:
        return None
    query = db.query(WarrantyRegistration).filter(
        WarrantyRegistration.sn_code == sn_code
    )
    if exclude_id is not None:
        query = query.filter(WarrantyRegistration.id != exclude_id)
    return query.first()


def _display_value_for(db: Session, key: str, value):
    """Compute the human-readable display value for a field, mirroring the
    logic used when a registration is first built (select options -> labels)."""
    if value is None:
        return None
    field = (
        db.query(FormField).filter(FormField.field_key == key).first()
    )
    if not field:
        return str(value)
    if field.field_type == "single_select":
        opt = next(
            (o for o in field.options if o.enabled and str(o.option_value) == str(value)),
            None,
        )
        return opt.option_label if opt else str(value)
    if field.field_type == "multi_select":
        arr = value if isinstance(value, list) else [value]
        labels = []
        for v in arr:
            opt = next(
                (o for o in field.options if o.enabled and str(o.option_value) == str(v)),
                None,
            )
            labels.append(opt.option_label if opt else str(v))
        return ", ".join(labels)
    return str(value)


# ---------------------------------------------------------------------------
# Public endpoint: submit registration
# ---------------------------------------------------------------------------

@router.post(
    "/api/warranty-registrations",
    status_code=201,
    summary="Submit a warranty registration",
    dependencies=[Depends(rate_limit(20, 60, "public_submit"))],
)
def submit_warranty(
    submit: WarrantySubmit,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
    request: Request = None,
):
    """
    Public endpoint for submitting a warranty registration.
    """
    # Logged-in users get their own name/email/phone pre-filled when they leave
    # those fields unchanged (they are shown as placeholders in the UI). This
    # keeps the submitted record tied to the account without forcing a retype of
    # information already provided at registration.
    answers = dict(submit.answers)
    if current_user is not None:
        prefill = {
            "name": current_user.display_name,
            "email": current_user.email,
            "phone": current_user.phone,
        }
        for key, value in prefill.items():
            existing = answers.get(key)
            if existing is None or (
                isinstance(existing, str) and existing.strip() == ""
            ):
                if value:
                    answers[key] = value

    column_values, answers_json = _build_payload(db, answers)

    if _sn_conflict(db, column_values.get("sn_code")):
        raise HTTPException(
            status_code=409,
            detail=f"SN Code '{column_values.get('sn_code')}' has already been registered",
        )

    registration = WarrantyRegistration(
        name=column_values["name"],
        email=column_values["email"],
        phone=column_values["phone"],
        platform_value=column_values["platform_value"],
        product_value=column_values["product_value"],
        sn_code=column_values["sn_code"],
        answers_json=json.dumps(answers_json, ensure_ascii=False),
        user_id=current_user.id if current_user else None,
    )
    db.add(registration)
    db.commit()
    db.refresh(registration)

    # Audit: a public warranty submission is a key "data change" and must be
    # recorded. Logged under actor_type="user" so it is visible in the
    # user-operations audit tab (anonymous submitters are labelled by the
    # identity they provided, or "匿名提交").
    if current_user is not None:
        _actor_type = "user"
        _actor_id = current_user.id
        _actor_name = current_user.email
    else:
        _actor_type = "user"
        _actor_id = None
        _actor_name = (
            column_values.get("email")
            or column_values.get("name")
            or "匿名提交"
        )
    record_audit(
        db=db,
        request=request,
        action="warranty.submit",
        actor_type=_actor_type,
        actor_id=_actor_id,
        actor_name=_actor_name,
        target_type="warranty",
        target_id=registration.id,
        summary=f"Warranty registration submitted (SN {column_values.get('sn_code')})",
        detail={
            "id": registration.id,
            "sn_code": column_values.get("sn_code"),
            "name": column_values.get("name"),
            "email": column_values.get("email"),
        },
    )

    return {
        "id": registration.id,
        "message": "Warranty registration submitted successfully",
    }


# ---------------------------------------------------------------------------
# Admin endpoint: list registrations
# ---------------------------------------------------------------------------

@router.get(
    "/api/admin/warranties",
    response_model=WarrantyListResponse,
    summary="List warranty registrations (admin)",
)
def list_warranties(
    page: int = Query(1, ge=1, description="Page number"),
    page_size: int = Query(10, ge=1, le=100, description="Items per page"),
    keyword: Optional[str] = Query(None, description="Search keyword (name, email, phone, sn_code)"),
    platform: Optional[str] = Query(None, description="Filter by platform"),
    product: Optional[str] = Query(None, description="Filter by product"),
    start_date: Optional[datetime] = Query(None, description="Start date (ISO 8601)"),
    end_date: Optional[datetime] = Query(None, description="End date (ISO 8601)"),
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_permission("warranty:read")),
):
    query = _apply_filters(
        db.query(WarrantyRegistration),
        keyword, platform, product, start_date, end_date,
    )

    total = query.count()
    items = (
        query.order_by(WarrantyRegistration.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": items,
    }


# ---------------------------------------------------------------------------
# Admin endpoint: create registration
# ---------------------------------------------------------------------------

@router.post(
    "/api/admin/warranties",
    status_code=201,
    summary="Create a warranty registration (admin)",
)
def create_warranty(
    submit: WarrantySubmit,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_permission("warranty:write")),
    request: Request = None,
):
    """
    Admin-only: create a warranty registration on behalf of a customer.
    Reuses the same validation as the public submission.
    """
    column_values, answers_json = _build_payload(db, submit.answers)

    if _sn_conflict(db, column_values.get("sn_code")):
        raise HTTPException(
            status_code=409,
            detail=f"SN Code '{column_values.get('sn_code')}' has already been registered",
        )

    registration = WarrantyRegistration(
        name=column_values["name"],
        email=column_values["email"],
        phone=column_values["phone"],
        platform_value=column_values["platform_value"],
        product_value=column_values["product_value"],
        sn_code=column_values["sn_code"],
        answers_json=json.dumps(answers_json, ensure_ascii=False),
        user_id=None,
    )
    db.add(registration)
    db.commit()
    db.refresh(registration)

    try:
        record_audit(
            db=db,
            request=request,
            action="warranty.create",
            actor_id=admin.id,
            actor_name=admin.username,
            target_type="warranty",
            target_id=registration.id,
            summary="Created warranty registration",
            detail={"id": registration.id},
        )
    except Exception:
        pass

    return {
        "id": registration.id,
        "message": "Warranty registration created successfully",
    }


# ---------------------------------------------------------------------------
# Admin endpoint: update registration
# ---------------------------------------------------------------------------

@router.put(
    "/api/admin/warranties/{id}",
    response_model=WarrantyDetailOut,
    summary="Update a warranty registration (admin)",
)
def update_warranty(
    id: int,
    body: WarrantyUpdate,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_permission("warranty:write")),
    request: Request = None,
):
    """
    Admin-only: edit a warranty registration. Accepts optional dedicated-column
    values and/or a full answers_json replacement. Keeps the dedicated columns
    and the answer snapshot consistent.
    """
    registration = (
        db.query(WarrantyRegistration)
        .filter(WarrantyRegistration.id == id)
        .first()
    )
    if not registration:
        raise HTTPException(status_code=404, detail="Registration not found")

    # Parse the existing answer snapshot.
    try:
        answers_list = json.loads(registration.answers_json or "[]")
    except Exception:
        answers_list = []
    if not isinstance(answers_list, list):
        answers_list = []

    # A full answers_json replacement takes precedence.
    if body.answers_json is not None:
        if not isinstance(body.answers_json, list):
            raise HTTPException(status_code=400, detail="answers_json must be a list")
        for item in body.answers_json:
            if not isinstance(item, dict) or "key" not in item:
                raise HTTPException(
                    status_code=400,
                    detail="Each answers_json item must be an object with a 'key'",
                )
        answers_list = body.answers_json

    # Apply dedicated-column overrides and keep the snapshot in sync.
    overrides = {
        "name": body.name,
        "email": body.email,
        "phone": body.phone,
        "platform_value": body.platform_value,
        "product_value": body.product_value,
        "sn_code": body.sn_code,
    }
    for col, val in overrides.items():
        if val is None:
            continue
        if col == "email" and val and not _EMAIL_RE.match(val):
            raise HTTPException(status_code=422, detail="Invalid email format")
        if col == "phone" and val and not _PHONE_RE.match(val):
            raise HTTPException(status_code=422, detail="Invalid phone format")

        setattr(registration, col, val)
        key = _COLUMN_TO_KEY.get(col)
        if key:
            entry = next((a for a in answers_list if a.get("key") == key), None)
            if entry is not None:
                entry["value"] = val
                entry["displayValue"] = _display_value_for(db, key, val)
            else:
                answers_list.append(
                    {
                        "key": key,
                        "label": key,
                        "value": val,
                        "displayValue": _display_value_for(db, key, val),
                    }
                )

    # SN uniqueness, excluding the record being edited.
    if _sn_conflict(db, registration.sn_code, exclude_id=id):
        raise HTTPException(
            status_code=409,
            detail=f"SN Code '{registration.sn_code}' has already been registered",
        )

    registration.answers_json = json.dumps(answers_list, ensure_ascii=False)
    db.commit()
    db.refresh(registration)

    try:
        record_audit(
            db=db,
            request=request,
            action="warranty.update",
            actor_id=admin.id,
            actor_name=admin.username,
            target_type="warranty",
            target_id=id,
            summary="Updated warranty registration",
            detail={"id": id},
        )
    except Exception:
        pass

    return registration


# ---------------------------------------------------------------------------
# Admin endpoint: delete registration
# ---------------------------------------------------------------------------

@router.delete(
    "/api/admin/warranties/{id}",
    summary="Delete a warranty registration (admin)",
)
def delete_warranty(
    id: int,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_permission("warranty:delete")),
    request: Request = None,
):
    """Admin-only: permanently delete a warranty registration."""
    registration = (
        db.query(WarrantyRegistration)
        .filter(WarrantyRegistration.id == id)
        .first()
    )
    if not registration:
        raise HTTPException(status_code=404, detail="Registration not found")

    db.delete(registration)
    db.commit()

    try:
        record_audit(
            db=db,
            request=request,
            action="warranty.delete",
            actor_id=admin.id,
            actor_name=admin.username,
            target_type="warranty",
            target_id=id,
            summary="Deleted warranty registration",
            detail={"id": id},
        )
    except Exception:
        pass

    return {"message": "Warranty registration deleted successfully"}


# ---------------------------------------------------------------------------
# Admin endpoint: export registrations (CSV / XLSX)
# ---------------------------------------------------------------------------

def _build_export_rows(records):
    """
    Build (headers, rows) for export.
    """
    fixed_headers = [
        "Submitted At", "Name", "Email", "Phone", "Platform", "Product", "SN Code",
    ]
    custom_cols = []
    seen = set()
    for rec in records:
        try:
            ans = json.loads(rec.answers_json or "[]")
        except Exception:
            ans = []
        for a in ans:
            k = a.get("key")
            if not k or k in _INDEPENDENT_COLUMN_KEYS or k in seen:
                continue
            seen.add(k)
            label = a.get("label") or k
            header = (
                label
                if label not in [c["header"] for c in custom_cols]
                else f"{label} ({k})"
            )
            custom_cols.append({"key": k, "header": header})

    rows = []
    for rec in records:
        try:
            ans_list = json.loads(rec.answers_json or "[]")
        except Exception:
            ans_list = []
        ans_map = {a.get("key"): a for a in ans_list}
        created = rec.created_at.strftime("%Y-%m-%d %H:%M:%S") if rec.created_at else ""
        row = [
            created,
            rec.name or "",
            rec.email or "",
            rec.phone or "",
            rec.platform_value or "",
            rec.product_value or "",
            rec.sn_code or "",
        ]
        for col in custom_cols:
            a = ans_map.get(col["key"])
            row.append(a.get("displayValue") if a else "")
        rows.append(row)

    return fixed_headers + [c["header"] for c in custom_cols], rows


def _export_csv(headers, rows):
    buf = StringIO()
    writer = csv.writer(buf)
    writer.writerow(headers)
    for row in rows:
        writer.writerow(row)
    return buf.getvalue().encode("utf-8-sig")


def _export_xlsx(headers, rows):
    from openpyxl import Workbook

    wb = Workbook()
    ws = wb.active
    ws.title = "Warranties"
    ws.append(headers)
    for row in rows:
        ws.append(row)
    out = BytesIO()
    wb.save(out)
    return out.getvalue()


@router.get(
    "/api/admin/warranties/export",
    summary="Export warranty registrations (admin, CSV/XLSX)",
)
def export_warranties(
    format: str = Query("csv", pattern="^(csv|xlsx)$", description="Export format"),
    keyword: Optional[str] = Query(None, description="Search keyword"),
    platform: Optional[str] = Query(None, description="Filter by platform"),
    product: Optional[str] = Query(None, description="Filter by product"),
    start_date: Optional[datetime] = Query(None, description="Start date (ISO 8601)"),
    end_date: Optional[datetime] = Query(None, description="End date (ISO 8601)"),
    db: Session = Depends(get_db),
    request: Request = None,
    admin: AdminUser = Depends(require_permission("warranty:export")),
):
    query = _apply_filters(
        db.query(WarrantyRegistration),
        keyword, platform, product, start_date, end_date,
    )
    records = query.order_by(WarrantyRegistration.created_at.desc()).all()

    headers, rows = _build_export_rows(records)
    ext = format.lower()
    if ext == "xlsx":
        content = _export_xlsx(headers, rows)
        media_type = (
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )
    else:
        content = _export_csv(headers, rows)
        media_type = "text/csv"

    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    filename = f"warranty_export_{stamp}.{ext}"

    try:
        record_audit(
            db=db,
            request=request,
            action="warranty.export",
            actor_id=admin.id,
            actor_name=admin.username,
            summary=f"Exported {len(rows)} record(s) as {ext.upper()}",
            detail={
                "format": ext,
                "count": len(rows),
                "keyword": keyword,
                "platform": platform,
                "product": product,
                "start_date": start_date.isoformat() if start_date else None,
                "end_date": end_date.isoformat() if end_date else None,
            },
        )
    except Exception:
        pass

    return StreamingResponse(
        iter([content]),
        media_type=media_type,
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


# ---------------------------------------------------------------------------
# Admin endpoint: registration detail
# ---------------------------------------------------------------------------

@router.get(
    "/api/admin/warranties/{id}",
    response_model=WarrantyDetailOut,
    summary="Get warranty registration detail (admin)",
)
def get_warranty(
    id: int,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_permission("warranty:read")),
):
    """Return the full detail of a single warranty registration, including answers_json."""
    registration = (
        db.query(WarrantyRegistration)
        .filter(WarrantyRegistration.id == id)
        .first()
    )
    if not registration:
        raise HTTPException(status_code=404, detail="Registration not found")
    return registration
