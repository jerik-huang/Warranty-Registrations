"""
Admin account management endpoints (admin).

GET  /api/admin/admins            – list admin accounts (id, username, role, enabled)
POST /api/admin/admins            – submit a NEW admin (pending approval)
PUT  /api/admin/admins/{admin_id} – submit an admin update:
                                     enable/disable, assign role, reset password
                                     (pending approval)

Like role changes, every write here creates a PENDING ApprovalRequest and never
mutates admin_users until a super_admin approves it.
"""

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.audit import record_audit
from app.auth import (
    get_current_admin,
    hash_password,
    verify_password,
    bump_account_version,
)
from app.database import get_db
from app.models import AdminUser, Role
from app.rbac import require_permission, get_admin_role_info
from app.approval_core import (
    create_pending_request,
    find_duplicate_pending,
    ACTION_ADMIN_CREATE,
    ACTION_ADMIN_UPDATE,
    ACTION_ADMIN_DELETE,
)

router = APIRouter()


# ---------------------------------------------------------------------------
# Request schemas
# ---------------------------------------------------------------------------

class AdminCreate(BaseModel):
    username: str
    password: str
    role_code: Optional[str] = None
    enabled: bool = True


class AdminUpdate(BaseModel):
    """Update payload for an admin. Password changes are intentionally NOT
    supported here: an admin may change only their OWN password via
    PUT /api/admin/me/password (self-service, requires current password)."""

    enabled: Optional[bool] = None
    role_code: Optional[str] = None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _serialize_request(req) -> dict:
    return {
        "id": req.id,
        "action_type": req.action_type,
        "status": req.status,
        "summary": req.summary,
        "target_type": req.target_type,
        "target_id": req.target_id,
        "created_at": req.created_at.isoformat() if req.created_at else None,
    }


# ---------------------------------------------------------------------------
# Read
# ---------------------------------------------------------------------------

@router.get("/api/admin/admins", summary="List admin accounts")
def list_admins(
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_permission("admin:manage")),
):
    """Return all admin accounts with their current role and enabled state."""
    admins = db.query(AdminUser).order_by(AdminUser.id).all()
    out = []
    for a in admins:
        out.append(
            {
                "id": a.id,
                "username": a.username,
                "enabled": a.enabled,
                "role_code": a.role.code if a.role else None,
                "role_name": a.role.name if a.role else None,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
        )
    return out


# ---------------------------------------------------------------------------
# Write -> pending approval request
# ---------------------------------------------------------------------------

@router.post(
    "/api/admin/admins",
    summary="Create a new admin account (pending approval)",
    status_code=status.HTTP_202_ACCEPTED,
)
def create_admin(
    body: AdminCreate,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_permission("admin:manage")),
):
    """Submit a new-admin request. Account is not created until a super_admin approves."""
    username = (body.username or "").strip()
    if not username:
        raise HTTPException(status_code=400, detail="Username is required")
    if not body.password or len(body.password) < 6:
        raise HTTPException(
            status_code=400, detail="Password must be at least 6 characters"
        )
    if db.query(AdminUser).filter(AdminUser.username == username).first():
        raise HTTPException(status_code=409, detail=f"Username '{username}' already exists")
    if body.role_code:
        role = db.query(Role).filter(Role.code == body.role_code).first()
        if role is None:
            raise HTTPException(
                status_code=400, detail=f"Unknown role_code: {body.role_code}"
            )

    # Validation: block a duplicate pending request of the same type (create).
    if find_duplicate_pending(
        db, ACTION_ADMIN_CREATE, payload={"username": username}
    ):
        raise HTTPException(
            status_code=409,
            detail="已存在相同类型（新建管理员）的待审批申请，请勿重复提交 / A pending create request for this admin already exists",
        )

    summary = f"Create admin '{username}'"
    if body.role_code:
        summary += f" (role: {body.role_code})"
    # Store only the bcrypt hash, never the raw password.
    pw_hash = hash_password(body.password)
    req = create_pending_request(
        db,
        admin,
        ACTION_ADMIN_CREATE,
        {
            "username": username,
            "password_hash": pw_hash,
            "role_code": body.role_code,
            "enabled": body.enabled,
        },
        summary,
        target_type="admin",
    )
    return _serialize_request(req)


@router.put(
    "/api/admin/admins/{target_id}",
    summary="Update an admin (enable/disable, role, password) – pending approval",
    status_code=status.HTTP_202_ACCEPTED,
)
def update_admin(
    target_id: int,
    body: AdminUpdate,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_permission("admin:manage")),
):
    """Submit an admin update. Changes are not applied until a super_admin approves."""
    target = db.get(AdminUser, target_id)
    if target is None:
        raise HTTPException(status_code=404, detail="Admin not found")

    changes = {}
    if body.enabled is not None:
        changes["enabled"] = bool(body.enabled)
    if body.role_code is not None:
        role = db.query(Role).filter(Role.code == body.role_code).first()
        if role is None:
            raise HTTPException(
                status_code=400, detail=f"Unknown role_code: {body.role_code}"
            )
        changes["role_code"] = body.role_code

    if not changes:
        raise HTTPException(status_code=400, detail="No fields to update")

    # Validation: block a duplicate pending request of the same type (update).
    if find_duplicate_pending(
        db, ACTION_ADMIN_UPDATE, target_type="admin", target_id=target.id
    ):
        raise HTTPException(
            status_code=409,
            detail="已存在相同类型（更新该管理员）的待审批申请，请勿重复提交 / A pending update request for this admin already exists",
        )

    summary = f"Update admin '{target.username}' ({', '.join(changes.keys())})"
    req = create_pending_request(
        db,
        admin,
        ACTION_ADMIN_UPDATE,
        changes,
        summary,
        target_type="admin",
        target_id=target.id,
    )
    return _serialize_request(req)


@router.delete(
    "/api/admin/admins/{target_id}",
    summary="Request deletion of a viewer admin (pending approval, super_admin only)",
    status_code=status.HTTP_202_ACCEPTED,
)
def delete_admin_request(
    target_id: int,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
):
    """Submit a delete-viewer-admin request.

    Only a super_admin may request it. The actual deletion happens only after a
    super_admin approves the resulting pending ApprovalRequest (same A3 workflow
    as every other admin write).
    """
    current_role, _ = get_admin_role_info(admin, db)
    if current_role != "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only a super_admin can request deletion of viewer admins",
        )

    target = db.get(AdminUser, target_id)
    if target is None:
        raise HTTPException(status_code=404, detail="Admin not found")
    if target.role is None or target.role.code != "viewer":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only viewer admins can be deleted",
        )
    if target.id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete your own account",
        )

    # Validation: block a duplicate pending request of the same type (delete).
    if find_duplicate_pending(
        db, ACTION_ADMIN_DELETE, target_type="admin", target_id=target.id
    ):
        raise HTTPException(
            status_code=409,
            detail="已存在相同类型（删除该管理员）的待审批申请，请勿重复提交 / A pending delete request for this admin already exists",
        )

    summary = f"Delete admin '{target.username}' (viewer)"
    req = create_pending_request(
        db,
        admin,
        ACTION_ADMIN_DELETE,
        {"target_admin_id": target.id},
        summary,
        target_type="admin",
        target_id=target.id,
    )
    return _serialize_request(req)


# ---------------------------------------------------------------------------
# Self-service password change (own account only)
# ---------------------------------------------------------------------------

class AdminChangeOwnPassword(BaseModel):
    """Change the CURRENT admin's own password. No approval required, but the
    current password must be verified. This is the ONLY way to change a password;
    super_admin cannot change another admin's password either."""

    current_password: str
    new_password: str


@router.put(
    "/api/admin/me/password",
    summary="Change the current admin's own password (self-service)",
)
def change_own_password(
    body: AdminChangeOwnPassword,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
):
    """Change the logged-in admin's own password.

    Enforced rule: an admin may only change THEIR OWN password. There is no path
    to change another admin's password — not even for super_admin. The current
    password is required to block password changes by a stolen session.
    """
    if not verify_password(body.current_password, admin.password_hash):
        record_audit(
            db, None, "admin.password.change.failed",
            actor_type="admin", actor_id=admin.id, actor_name=admin.username,
            target_type="admin_user", target_id=admin.id,
            summary=f"Failed password change (wrong current password) for {admin.username}",
        )
        raise HTTPException(status_code=401, detail="Current password is incorrect")

    if not body.new_password or len(body.new_password) < 6:
        raise HTTPException(
            status_code=400, detail="new_password must be at least 6 characters"
        )

    admin.password_hash = hash_password(body.new_password)
    # Invalidate all existing tokens for this admin so a stolen session dies.
    bump_account_version(db, admin.username)
    db.commit()

    record_audit(
        db, None, "admin.password.change",
        actor_type="admin", actor_id=admin.id, actor_name=admin.username,
        target_type="admin_user", target_id=admin.id,
        summary=f"Admin '{admin.username}' changed their own password",
    )
    return {"message": "Password changed successfully"}
