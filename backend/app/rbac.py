"""
Role-Based Access Control (RBAC).

Defines the catalog of permission codes, the default permission set per role,
and the ``require_permission`` FastAPI dependency used to guard admin endpoints.

Role decision (2026-08-07): only TWO roles exist —
  - ``super_admin`` : every permission; bypasses all checks.
  - ``viewer``      : read-only (warranty/audit/dashboard/form read).
"""

from fastapi import Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.auth import get_current_admin
from app.database import get_db
from app.models import AdminUser, Role, RolePermission

# Human-readable catalog of every permission code in the system.
PERMISSIONS: dict[str, str] = {
    "warranty:read": "View warranty registrations",
    "warranty:write": "Create / edit warranty registrations",
    "warranty:delete": "Delete warranty registrations",
    "warranty:export": "Export warranty registrations",
    "audit:read": "View audit logs",
    "dashboard:read": "View data dashboard",
    "form:read": "View form configuration",
    "form:write": "Create / modify form fields and options",
    "role:read": "View roles and permissions",
    "role:write": "Manage roles and role permissions",
    "admin:manage": "Manage admin accounts",
}

# Default permission set granted to each seeded role code.
ROLE_PERMISSIONS: dict[str, set[str]] = {
    "super_admin": set(PERMISSIONS.keys()),  # all
    "viewer": {
        "warranty:read",
        "audit:read",
        "dashboard:read",
        "form:read",
    },
}

PERMISSION_ERROR = HTTPException(
    status_code=status.HTTP_403_FORBIDDEN,
    detail="You do not have permission to perform this action",
)


def get_admin_role_info(admin: AdminUser, db: Session):
    """
    Return ``(role_code, permissions_set)`` for an admin.

    Fails closed: an admin with no role (role_id is None) gets an empty
    permission set, so every ``require_permission`` check will deny.
    """
    if admin.role_id is None:
        return None, set()
    role = db.get(Role, admin.role_id)
    if role is None:
        return None, set()
    if role.code == "super_admin":
        return role.code, set(PERMISSIONS.keys())
    perms = {
        p.permission_code
        for p in db.query(RolePermission)
        .filter(RolePermission.role_id == role.id)
        .all()
    }
    return role.code, perms


def require_permission(code: str):
    """
    FastAPI dependency factory.

    Usage::
        admin: AdminUser = Depends(require_permission("form:write"))

    Returns the authenticated ``AdminUser`` after verifying the requested
    permission. ``super_admin`` always passes.
    """

    def _dep(
        admin: AdminUser = Depends(get_current_admin),
        db: Session = Depends(get_db),
    ) -> AdminUser:
        _, perms = get_admin_role_info(admin, db)
        if code not in perms:
            raise PERMISSION_ERROR
        return admin

    return _dep
