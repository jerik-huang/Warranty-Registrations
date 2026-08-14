"""
User self-service warranty routes.

These endpoints let a logged-in end-user view, update, and delete ONLY their own
warranty registrations. Every handler enforces ownership: a record with no owner
or owned by another user returns 403, a missing record returns 404, and an
unauthenticated request returns 401 (raised by get_current_user).

All business validation reuses the shared helpers from app.routers.warranty so
user edits go through the exact same rules as public/admin submissions.
"""

import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.audit import record_audit
from app.auth import get_current_user
from app.database import get_db
from app.models import User, WarrantyRegistration
from app.schemas import WarrantySubmit
from app.routers.warranty import _build_payload, _sn_conflict

router = APIRouter(prefix="/api/auth")


def _serialize(reg: WarrantyRegistration) -> dict:
    """Map a registration row to the JSON shape the frontend expects."""
    try:
        answers = json.loads(reg.answers_json or "[]")
    except Exception:
        answers = []
    if not isinstance(answers, list):
        answers = []
    return {
        "id": reg.id,
        "name": reg.name,
        "email": reg.email,
        "phone": reg.phone,
        "platform": reg.platform_value,
        "product": reg.product_value,
        "sn_code": reg.sn_code,
        "answers_json": answers,
        "created_at": reg.created_at.isoformat() if reg.created_at else None,
    }


def _require_owner(reg: Optional[WarrantyRegistration], user: User):
    """Raise 404/403 if the record is missing or not owned by the caller."""
    if reg is None:
        raise HTTPException(status_code=404, detail="Registration not found")
    if reg.user_id is None or reg.user_id != user.id:
        raise HTTPException(
            status_code=403,
            detail="You can only access your own warranty registration",
        )


@router.get("/my-warranties/{id}")
def get_my_warranty(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return the original values of one of the caller's own registrations."""
    registration = (
        db.query(WarrantyRegistration)
        .filter(WarrantyRegistration.id == id)
        .first()
    )
    _require_owner(registration, current_user)
    return _serialize(registration)


@router.put("/my-warranties/{id}")
def update_my_warranty(
    id: int,
    body: WarrantySubmit,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    request: Request = None,
):
    """Update one of the caller's own registrations.

    The frontend sends the full `answers` object. Fields the user left unchanged
    are sent back with their original value (so the original is preserved); fields
    the user cleared become empty and are stored as empty.
    """
    registration = (
        db.query(WarrantyRegistration)
        .filter(WarrantyRegistration.id == id)
        .first()
    )
    _require_owner(registration, current_user)

    column_values, answers_json = _build_payload(db, body.answers)

    # SN uniqueness, excluding the record being edited.
    sn = column_values.get("sn_code")
    if sn and _sn_conflict(db, sn, exclude_id=id):
        raise HTTPException(
            status_code=409,
            detail=f"SN Code '{sn}' has already been registered",
        )

    registration.name = column_values["name"]
    registration.email = column_values["email"]
    registration.phone = column_values["phone"]
    registration.platform_value = column_values["platform_value"]
    registration.product_value = column_values["product_value"]
    registration.sn_code = column_values["sn_code"]
    registration.answers_json = json.dumps(answers_json, ensure_ascii=False)

    db.commit()
    db.refresh(registration)

    try:
        record_audit(
            db=db,
            request=request,
            action="warranty.update",
            actor_type="user",
            actor_id=current_user.id,
            actor_name=getattr(current_user, "username", None)
            or getattr(current_user, "email", None),
            target_type="warranty",
            target_id=id,
            summary="User updated own warranty registration",
            detail={"id": id},
        )
    except Exception:
        pass

    return _serialize(registration)


@router.delete("/my-warranties/{id}")
def delete_my_warranty(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    request: Request = None,
):
    """Permanently delete one of the caller's own registrations."""
    registration = (
        db.query(WarrantyRegistration)
        .filter(WarrantyRegistration.id == id)
        .first()
    )
    _require_owner(registration, current_user)

    db.delete(registration)
    db.commit()

    try:
        record_audit(
            db=db,
            request=request,
            action="warranty.delete",
            actor_type="user",
            actor_id=current_user.id,
            actor_name=getattr(current_user, "username", None)
            or getattr(current_user, "email", None),
            target_type="warranty",
            target_id=id,
            summary="User deleted own warranty registration",
            detail={"id": id},
        )
    except Exception:
        pass

    return {"message": "Warranty registration deleted successfully"}
