"""
Approval-workflow core logic for role / permission / admin-account changes.

Design rule (per requirement): a data-changing operation NEVER mutates the
target tables (roles, role_permissions, admin_users) directly. Instead it is
captured as a pending ``ApprovalRequest``. Only when a super_admin approves the
request does ``apply_request`` write the actual data.

This file holds the two shared primitives:
  - ``create_pending_request`` : persist a pending request + audit entry.
  - ``apply_request``          : materialize an approved request into real data.
"""

from datetime import datetime
from sqlalchemy.orm import Session

from app.auth import bump_account_version, hash_password
from app.audit import record_audit
from app.models import AdminUser, ApprovalRequest, Role, RolePermission

# Action types handled by apply_request.
ACTION_ROLE_CREATE = "role_create"
ACTION_ROLE_UPDATE = "role_update"
ACTION_ROLE_PERMS = "role_permissions_update"
ACTION_ADMIN_CREATE = "admin_create"
ACTION_ADMIN_UPDATE = "admin_update"
ACTION_ADMIN_DELETE = "admin_delete"


def _is_super_admin(admin) -> bool:
    """Return True if the admin holds the built-in super_admin role."""
    return bool(admin) and getattr(admin, "role", None) is not None and admin.role.code == "super_admin"


# Keys whose values must never be written to logs / API responses in clear form.
_PASSWORD_HINTS = ("password", "pwd", "passwd")


def redact_password_fields(obj):
    """Return a deep-ish copy of a dict/list with any password-like key replaced
    by a redaction marker. Used so audit logs and the approval-queue API never
    surface raw credentials (or even their hashes) to callers.

    The *stored* ApprovalRequest.payload still keeps the bcrypt hash (it is
    required to materialize the change on approval); only the audit detail and
    the API serialization are redacted.
    """
    if isinstance(obj, dict):
        return {
            k: (
                "***redacted***"
                if any(h in k.lower() for h in _PASSWORD_HINTS)
                else redact_password_fields(v)
            )
            for k, v in obj.items()
        }
    if isinstance(obj, list):
        return [redact_password_fields(v) for v in obj]
    return obj


def create_pending_request(
    db: Session,
    admin: AdminUser,
    action_type: str,
    payload: dict,
    summary: str,
    target_type: str = None,
    target_id=None,
):
    """Persist a pending change request and record a submit audit entry.

    Does NOT touch roles / role_permissions / admin_users.
    """
    req = ApprovalRequest(
        requester_id=admin.id,
        requester_name=admin.username,
        action_type=action_type,
        payload=payload,
        summary=(summary or "")[:255],
        status="pending",
        target_type=target_type,
        target_id=str(target_id) if target_id is not None else None,
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    record_audit(
        db,
        None,
        action=f"approval.submit.{action_type}",
        actor_type="admin",
        actor_id=admin.id,
        actor_name=admin.username,
        target_type="approval_request",
        target_id=req.id,
        summary=f"Submitted pending request: {summary}",
        # Never persist raw credentials (or hashes) in the audit detail.
        detail={"action_type": action_type, "payload": redact_password_fields(payload)},
    )
    return req


def find_duplicate_pending(
    db: Session,
    action_type: str,
    target_type: str = None,
    target_id=None,
    payload: dict = None,
):
    """Return an existing PENDING ApprovalRequest representing the same admin
    matter, or None when there is no duplicate.

    Used to prevent submitting the same type of admin request twice while one is
    still awaiting approval. Dedupe keys:
      - Actions on an existing admin (update/delete): (action_type, target_type, target_id).
      - Create (no target yet): (action_type, payload username).
    """
    q = db.query(ApprovalRequest).filter(
        ApprovalRequest.action_type == action_type,
        ApprovalRequest.status == "pending",
    )
    if target_id is not None:
        return q.filter(
            ApprovalRequest.target_type == target_type,
            ApprovalRequest.target_id == str(target_id),
        ).first()
    if payload and payload.get("username"):
        disc = payload["username"]
        for req in q.all():
            pl = req.payload or {}
            if pl.get("username") == disc:
                return req
    return None


def apply_request(db: Session, req: ApprovalRequest, reviewer: AdminUser):
    """Materialize an approved request into the real tables.

    Raises ValueError with a human-readable message when the request is no
    longer applicable (e.g. target role/admin missing).
    """
    pt = req.payload or {}

    if req.action_type == ACTION_ROLE_CREATE:
        role = Role(
            code=pt["code"],
            name=pt.get("name") or pt["code"],
            description=pt.get("description"),
            is_system=False,
        )
        db.add(role)
        db.flush()
        for pc in pt.get("permissions", []):
            db.add(RolePermission(role_id=role.id, permission_code=pc))
        req.target_type = "role"
        req.target_id = str(role.id)

    elif req.action_type == ACTION_ROLE_UPDATE:
        role = db.get(Role, int(req.target_id))
        if role is None:
            raise ValueError("Target role no longer exists")
        if "name" in pt:
            role.name = pt["name"]
        if "description" in pt:
            role.description = pt.get("description")

    elif req.action_type == ACTION_ROLE_PERMS:
        role = db.get(Role, int(req.target_id))
        if role is None:
            raise ValueError("Target role no longer exists")
        if role.is_system:
            raise ValueError("System role permissions are fixed and cannot be changed")
        db.query(RolePermission).filter(RolePermission.role_id == role.id).delete()
        for pc in pt.get("permissions", []):
            db.add(RolePermission(role_id=role.id, permission_code=pc))

    elif req.action_type == ACTION_ADMIN_CREATE:
        # The pending payload stores a bcrypt hash (password_hash), never the
        # raw password. Fall back to the legacy plaintext field if present.
        pw_hash = pt.get("password_hash") or hash_password(pt.get("password", ""))
        admin = AdminUser(
            username=pt["username"],
            password_hash=pw_hash,
            enabled=bool(pt.get("enabled", True)),
        )
        db.add(admin)
        db.flush()
        role = db.query(Role).filter(Role.code == pt.get("role_code")).first()
        if role is not None:
            admin.role_id = role.id
        req.target_type = "admin"
        req.target_id = str(admin.id)

    elif req.action_type == ACTION_ADMIN_UPDATE:
        admin = db.get(AdminUser, int(req.target_id))
        if admin is None:
            raise ValueError("Target admin no longer exists")
        # Safety: never strip the only super_admin of its role (would lock out).
        if admin.role and admin.role.code == "super_admin":
            new_role = pt.get("role_code")
            if new_role is not None and new_role != "super_admin":
                raise ValueError("Cannot change the role of the sole super_admin")
        if "enabled" in pt:
            admin.enabled = bool(pt["enabled"])
        if "role_code" in pt:
            role = db.query(Role).filter(Role.code == pt["role_code"]).first()
            admin.role_id = role.id if role is not None else None
        # Prefer the already-hashed value from the pending payload; fall back to
        # hashing a legacy plaintext field. Never store a raw password. On a
        # password change, bump the account token version so old tokens die (U11).
        if pt.get("new_password_hash"):
            admin.password_hash = pt["new_password_hash"]
            bump_account_version(db, admin.username)
        elif pt.get("new_password"):
            admin.password_hash = hash_password(pt["new_password"])
            bump_account_version(db, admin.username)

    elif req.action_type == ACTION_ADMIN_DELETE:
        admin = db.get(AdminUser, int(req.target_id))
        if admin is None:
            raise ValueError("Target admin no longer exists")
        # Only viewer admins may be removed this way. A viewer is never a
        # super_admin, but guard explicitly so the rule can never regress.
        if admin.role is None or admin.role.code != "viewer":
            raise ValueError("Only viewer admins can be deleted")
        db.delete(admin)
        req.target_type = "admin"

    else:
        raise ValueError(f"Unknown action_type: {req.action_type}")

    db.flush()


def finalize_review(
    db: Session,
    req: ApprovalRequest,
    reviewer: AdminUser,
    approved: bool,
    note: str = "",
):
    """Mark a request approved/rejected and (if approved) apply it.

    Returns the updated request.
    """
    if req.status != "pending":
        raise ValueError(f"Request already {req.status}")

    req.reviewer_id = reviewer.id
    req.reviewer_name = reviewer.username
    req.review_note = (note or "")[:500]
    req.reviewed_at = datetime.now()

    if approved:
        apply_request(db, req, reviewer)
        req.status = "approved"
        action = f"approval.approve.{req.action_type}"
        summary = f"Approved: {req.summary}"
    else:
        req.status = "rejected"
        action = f"approval.reject.{req.action_type}"
        summary = f"Rejected: {req.summary}"

    db.commit()
    db.refresh(req)
    record_audit(
        db,
        None,
        action=action,
        actor_type="admin",
        actor_id=reviewer.id,
        actor_name=reviewer.username,
        target_type="approval_request",
        target_id=req.id,
        summary=summary,
        detail={"status": req.status, "note": req.review_note},
    )
    return req
