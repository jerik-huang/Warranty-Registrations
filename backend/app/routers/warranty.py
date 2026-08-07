"""
Warranty registration routes.

Public endpoints:
    POST /api/warranty-registrations  – Submit a warranty registration

Admin endpoints (require authentication):
    GET /api/admin/warranties         – List registrations (paginated + filtered)
    GET /api/admin/warranties/{id}    – Get registration detail
"""

import json
import re
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.auth import get_current_admin
from app.database import get_db
from app.models import AdminUser, FormField, WarrantyRegistration
from app.schemas import (
    WarrantyDetailOut,
    WarrantyListOut,
    WarrantyListResponse,
    WarrantySubmit,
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


# ---------------------------------------------------------------------------
# Public endpoint: submit registration
# ---------------------------------------------------------------------------

@router.post(
    "/api/warranty-registrations",
    status_code=201,
    summary="Submit a warranty registration",
)
def submit_warranty(
    submit: WarrantySubmit,
    db: Session = Depends(get_db),
):
    """
    Public endpoint for submitting a warranty registration.

    Reads the current enabled form configuration, validates the submitted
    answers (required fields, email format, phone format, option legitimacy,
    SN Code uniqueness), then stores the data in dedicated columns plus an
    answers_json snapshot.
    """
    # Load current enabled form fields (sorted by sort_order)
    fields = (
        db.query(FormField)
        .filter(FormField.enabled == True)
        .order_by(FormField.sort_order)
        .all()
    )

    answers = submit.answers  # dict[str, Any]
    enabled_keys = {f.field_key for f in fields}

    # Build the answers_json snapshot
    answers_json: list[dict] = []

    # Track values for independent columns
    column_values: dict[str, Optional[str]] = {
        "name": None,
        "email": None,
        "phone": None,
        "platform_value": None,
        "product_value": None,
        "sn_code": None,
    }

    # ------------------------------------------------------------------
    # Validate each enabled field
    # ------------------------------------------------------------------
    for field in fields:
        raw_value = answers.get(field.field_key)

        # Treat None / empty string / empty list as "not provided"
        is_empty = (
            raw_value is None
            or (isinstance(raw_value, str) and raw_value.strip() == "")
            or (isinstance(raw_value, list) and len(raw_value) == 0)
        )

        # Required check
        if field.required and is_empty:
            raise HTTPException(
                status_code=422,
                detail=f"Field '{field.label}' is required",
            )

        # Skip if not provided and not required
        if is_empty:
            continue

        value = raw_value

        # --- Type-specific validation ---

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
            # Accept either a list or a comma-separated string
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

        # --- Build display value ---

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
            # For text/textarea/email/phone, displayValue = value
            display_value = str(value)

        # Append to answers_json snapshot
        answers_json.append(
            {
                "key": field.field_key,
                "label": field.label,
                "value": value,
                "displayValue": display_value,
            }
        )

        # Populate independent columns
        if field.field_key in _KEY_TO_COLUMN:
            col_name = _KEY_TO_COLUMN[field.field_key]
            if field.field_type == "multi_select":
                column_values[col_name] = json.dumps(value)
            else:
                column_values[col_name] = str(value)

    # ------------------------------------------------------------------
    # SN Code uniqueness check
    # ------------------------------------------------------------------
    sn_code = column_values.get("sn_code")
    if sn_code:
        existing = (
            db.query(WarrantyRegistration)
            .filter(WarrantyRegistration.sn_code == sn_code)
            .first()
        )
        if existing:
            raise HTTPException(
                status_code=409,
                detail=f"SN Code '{sn_code}' has already been registered",
            )

    # ------------------------------------------------------------------
    # Persist the registration
    # ------------------------------------------------------------------
    registration = WarrantyRegistration(
        name=column_values["name"],
        email=column_values["email"],
        phone=column_values["phone"],
        platform_value=column_values["platform_value"],
        product_value=column_values["product_value"],
        sn_code=column_values["sn_code"],
        answers_json=json.dumps(answers_json, ensure_ascii=False),
    )
    db.add(registration)
    db.commit()
    db.refresh(registration)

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
    admin: AdminUser = Depends(get_current_admin),
):
    """
    Return a paginated, filterable list of warranty registrations.

    Filters:
      - keyword:     Search across name, email, phone, sn_code (ILIKE)
      - platform:    Exact match on platform_value
      - product:     Exact match on product_value
      - start_date:  created_at >= start_date
      - end_date:    created_at <= end_date
    """
    query = db.query(WarrantyRegistration)

    # Keyword search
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

    # Platform filter
    if platform:
        query = query.filter(WarrantyRegistration.platform_value == platform)

    # Product filter
    if product:
        query = query.filter(WarrantyRegistration.product_value == product)

    # Date range filters
    if start_date:
        query = query.filter(WarrantyRegistration.created_at >= start_date)
    if end_date:
        query = query.filter(WarrantyRegistration.created_at <= end_date)

    # Pagination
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
    admin: AdminUser = Depends(get_current_admin),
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
