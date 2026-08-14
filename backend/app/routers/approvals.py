"""
Approval workflow endpoints (admin).

GET  /api/admin/approval-requests            – list requests (filter by ?status=)
POST /api/admin/approval-requests/{id}/approve – approve a pending request
                                                 (SUPER_ADMIN ONLY; applies the change)
POST /api/admin/approval-requests/{id}/reject  – reject a pending request
                                                 (SUPER_ADMIN ONLY)

Approving is the ONLY operation that mutates the target tables
(roles / role_permissions / admin_users). Everyone else can only submit
pending requests (see routers/roles.py and routers/admin_users.py).
"""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.auth import get_current_admin
from app.database import get_db
from app.models import AdminUser, ApprovalRequest
from app.rbac import get_admin_role_info, require_permission
from app.approval_core import finalize_review, redact_password_fields

router = APIRouter()


class ReviewBody(BaseModel):
    note: Optional[str] = None


def _require_super_admin(admin: AdminUser, db: Session):
    role_code, _ = get_admin_role_info(admin, db)
    if role_code != "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only a super_admin can approve or reject requests",
        )


def _serialize(req) -> dict:
    return {
        "id": req.id,
        "action_type": req.action_type,
        "status": req.status,
        "summary": req.summary,
        # Redact any password-like fields so the queue never exposes hashes.
        "payload": redact_password_fields(req.payload),
        "target_type": req.target_type,
        "target_id": req.target_id,
        "requester_id": req.requester_id,
        "requester_name": req.requester_name,
        "reviewer_id": req.reviewer_id,
        "reviewer_name": req.reviewer_name,
        "review_note": req.review_note,
        "reviewed_at": req.reviewed_at.isoformat() if req.reviewed_at else None,
        "created_at": req.created_at.isoformat() if req.created_at else None,
    }


@router.get("/api/admin/approval-requests", summary="List approval requests")
def list_requests(
    status_filter: Optional[str] = None,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(
        # Anyone who can submit role/admin changes may view the queue.
        require_permission("role:write")
    ),
):
    """List approval requests, newest first. Optional ?status=pending|approved|rejected."""
    q = db.query(ApprovalRequest)
    if status_filter:
        q = q.filter(ApprovalRequest.status == status_filter)
    items = q.order_by(ApprovalRequest.id.desc()).all()
    return [_serialize(r) for r in items]


@router.post(
    "/api/admin/approval-requests/{request_id}/approve",
    summary="Approve a request (super_admin only)",
    status_code=status.HTTP_200_OK,
)
def approve_request(
    request_id: int,
    body: ReviewBody,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_permission("role:write")),
):
    _require_super_admin(admin, db)
    req = db.get(ApprovalRequest, request_id)
    if req is None:
        raise HTTPException(status_code=404, detail="Request not found")
    try:
        req = finalize_review(db, req, admin, approved=True, note=body.note)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return _serialize(req)


@router.post(
    "/api/admin/approval-requests/{request_id}/reject",
    summary="Reject a request (super_admin only)",
    status_code=status.HTTP_200_OK,
)
def reject_request(
    request_id: int,
    body: ReviewBody,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_permission("role:write")),
):
    _require_super_admin(admin, db)
    req = db.get(ApprovalRequest, request_id)
    if req is None:
        raise HTTPException(status_code=404, detail="Request not found")
    try:
        req = finalize_review(db, req, admin, approved=False, note=body.note)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return _serialize(req)
