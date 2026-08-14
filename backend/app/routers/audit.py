"""
Audit-log routes (admin).

GET /api/admin/audit-logs – list audit entries (paginated + filtered).
"""

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.auth import get_current_admin
from app.database import get_db
from app.models import AdminUser, AuditLog
from app.rbac import require_permission
from app.schemas import AuditLogListResponse

router = APIRouter()

# Permission gating (P0 task 3): only actors with "audit:read" may list logs.
# super_admin bypasses all checks.


@router.get(
    "/api/admin/audit-logs",
    response_model=AuditLogListResponse,
    summary="List audit logs (admin)",
)
def list_audit_logs(
    page: int = Query(1, ge=1, description="Page number"),
    page_size: int = Query(20, ge=1, le=200, description="Items per page"),
    action: Optional[str] = Query(None, description="Exact action code, e.g. admin.login"),
    actor_type: Optional[str] = Query(
        None, description="Actor type: admin / user / system"
    ),
    actor_name: Optional[str] = Query(None, description="Actor name search (ILIKE)"),
    start_date: Optional[datetime] = Query(None, description="created_at >= start_date (ISO 8601)"),
    end_date: Optional[datetime] = Query(None, description="created_at <= end_date (ISO 8601)"),
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_permission("audit:read")),
):
    """
    Return a paginated, filterable list of audit-log entries.

    Filters:
      - action:     Exact match on action code.
      - actor_type: Exact match on actor type.
      - actor_name: ILIKE search on actor_name.
      - start_date / end_date: created_at window.
    """
    query = db.query(AuditLog)
    if action:
        query = query.filter(AuditLog.action == action)
    if actor_type:
        query = query.filter(AuditLog.actor_type == actor_type)
    if actor_name:
        query = query.filter(AuditLog.actor_name.ilike(f"%{actor_name}%"))
    if start_date:
        query = query.filter(AuditLog.created_at >= start_date)
    if end_date:
        query = query.filter(AuditLog.created_at <= end_date)

    total = query.count()
    items = (
        query.order_by(AuditLog.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {"total": total, "page": page, "page_size": page_size, "items": items}
