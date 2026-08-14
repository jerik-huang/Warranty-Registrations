"""
Role & permission endpoints (admin).

GET /api/admin/roles – list roles with their effective permission codes.

Write operations (create / update / permission edit) do NOT change data directly.
Each one creates a PENDING ApprovalRequest (require_permission("role:write")).
The actual roles / role_permissions tables are only mutated when a super_admin
approves the request (see routers/approvals.py -> apply_request).
"""

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.auth import get_current_admin
from app.database import get_db
from app.models import AdminUser, Role, RolePermission
from app.rbac import PERMISSIONS, require_permission
from app.approval_core import (
    create_pending_request,
    ACTION_ROLE_CREATE,
    ACTION_ROLE_UPDATE,
    ACTION_ROLE_PERMS,
)

router = APIRouter()


# ---------------------------------------------------------------------------
# Request schemas
# ---------------------------------------------------------------------------

class RoleCreate(BaseModel):
    code: str
    name: Optional[str] = None
    description: Optional[str] = None
    permissions: List[str] = []


class RoleUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None


class RolePermsUpdate(BaseModel):
    permissions: List[str]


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


def _validate_permissions(perms: List[str]):
    invalid = [p for p in perms if p not in PERMISSIONS]
    if invalid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown permission codes: {invalid}",
        )


# ---------------------------------------------------------------------------
# Read
# ---------------------------------------------------------------------------

@router.get("/api/admin/roles", summary="List roles and their permissions")
def list_roles(
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_permission("role:read")),
):
    """Return all roles with their effective permission codes (sorted)."""
    roles = db.query(Role).order_by(Role.id).all()
    out = []
    for r in roles:
        if r.code == "super_admin":
            perms = sorted(PERMISSIONS.keys())
        else:
            perms = sorted(
                p.permission_code
                for p in db.query(RolePermission)
                .filter(RolePermission.role_id == r.id)
                .all()
            )
        out.append(
            {
                "id": r.id,
                "code": r.code,
                "name": r.name,
                "description": r.description,
                "is_system": r.is_system,
                "permissions": perms,
            }
        )
    return out


# ---------------------------------------------------------------------------
# Write -> pending approval request (never mutates data directly)
# ---------------------------------------------------------------------------

@router.post(
    "/api/admin/roles",
    summary="Create a new role (pending approval)",
    status_code=status.HTTP_202_ACCEPTED,
)
def create_role(
    body: RoleCreate,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_permission("role:write")),
):
    """Submit a role-create request. Data is unchanged until a super_admin approves."""
    code = (body.code or "").strip()
    if not code:
        raise HTTPException(status_code=400, detail="Role code is required")
    if code == "super_admin":
        raise HTTPException(
            status_code=400,
            detail="Cannot create a role with the reserved code 'super_admin'",
        )
    if db.query(Role).filter(Role.code == code).first():
        raise HTTPException(status_code=409, detail=f"Role code '{code}' already exists")
    _validate_permissions(body.permissions)

    summary = f"Create role '{code}' with {len(body.permissions)} permission(s)"
    req = create_pending_request(
        db,
        admin,
        ACTION_ROLE_CREATE,
        {
            "code": code,
            "name": body.name,
            "description": body.description,
            "permissions": body.permissions,
        },
        summary,
        target_type="role",
    )
    return _serialize_request(req)


@router.put(
    "/api/admin/roles/{role_id}",
    summary="Update a role's name/description (pending approval)",
    status_code=status.HTTP_202_ACCEPTED,
)
def update_role(
    role_id: int,
    body: RoleUpdate,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_permission("role:write")),
):
    """Submit a role-info update. Data is unchanged until a super_admin approves."""
    role = db.get(Role, role_id)
    if role is None:
        raise HTTPException(status_code=404, detail="Role not found")

    changes = {}
    if body.name is not None:
        changes["name"] = body.name
    if body.description is not None:
        changes["description"] = body.description
    if not changes:
        raise HTTPException(status_code=400, detail="No fields to update")

    summary = f"Update role '{role.code}' ({', '.join(changes.keys())})"
    req = create_pending_request(
        db,
        admin,
        ACTION_ROLE_UPDATE,
        changes,
        summary,
        target_type="role",
        target_id=role.id,
    )
    return _serialize_request(req)


@router.put(
    "/api/admin/roles/{role_id}/permissions",
    summary="Replace a role's permissions (pending approval)",
    status_code=status.HTTP_202_ACCEPTED,
)
def update_role_permissions(
    role_id: int,
    body: RolePermsUpdate,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_permission("role:write")),
):
    """Submit a permission-set change for a role. Data is unchanged until approved."""
    role = db.get(Role, role_id)
    if role is None:
        raise HTTPException(status_code=404, detail="Role not found")
    if role.is_system:
        raise HTTPException(
            status_code=400,
            detail="System role permissions are fixed and cannot be changed",
        )
    _validate_permissions(body.permissions)

    summary = f"Set {len(body.permissions)} permission(s) for role '{role.code}'"
    req = create_pending_request(
        db,
        admin,
        ACTION_ROLE_PERMS,
        {"permissions": body.permissions},
        summary,
        target_type="role",
        target_id=role.id,
    )
    return _serialize_request(req)
