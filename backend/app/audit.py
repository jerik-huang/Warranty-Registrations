"""
Audit logging helper.

Provides record_audit() to persist an audit_logs row for sensitive operations
(admin login, form-config changes, exports, etc.). It is strictly best-effort:
any failure inside record_audit is swallowed so it can never break the primary
request path.
"""

import json
import logging
from typing import Any, Optional

from fastapi import Request
from sqlalchemy.orm import Session

from app.models import AuditLog

logger = logging.getLogger(__name__)


def _client_ip(request: Optional[Request]) -> Optional[str]:
    if request is None:
        return None
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        # Take the original client IP from the left-most entry.
        return forwarded.split(",")[0].strip()
    if request.client is not None:
        return request.client.host
    return None


def record_audit(
    db: Session,
    request: Optional[Request],
    action: str,
    actor_type: str = "admin",
    actor_id: Optional[int] = None,
    actor_name: Optional[str] = None,
    target_type: Optional[str] = None,
    target_id: Optional[Any] = None,
    summary: str = "",
    detail: Optional[Any] = None,
) -> None:
    """
    Persist an audit-log entry. Never raises.

    Args:
        db:          SQLAlchemy session.
        request:     FastAPI Request (used for ip / user-agent). May be None.
        action:      Action code, e.g. "admin.login", "field.update".
        actor_type:  "admin" | "user" | "system".
        actor_id:    Operator id (e.g. admin.id).
        actor_name:  Redundant operator name for display.
        target_type: Object type, e.g. "form_field" | "field_option".
        target_id:   Object id (coerced to str).
        summary:     Human-readable summary (<=255 chars).
        detail:      Arbitrary JSON-serializable snapshot (before/after, params).
    """
    try:
        ua = None
        if request is not None:
            ua = request.headers.get("user-agent")
            if ua and len(ua) > 255:
                ua = ua[:255]
        log = AuditLog(
            actor_type=actor_type,
            actor_id=actor_id,
            actor_name=actor_name[:64] if actor_name else None,
            action=action[:64] if action else "unknown",
            target_type=target_type[:32] if target_type else None,
            target_id=str(target_id) if target_id is not None else None,
            summary=summary[:255],
            detail_json=(
                json.dumps(detail, ensure_ascii=False) if detail is not None else None
            ),
            ip=_client_ip(request),
            user_agent=ua,
        )
        db.add(log)
        db.commit()
    except Exception as exc:  # best-effort: never break the main flow
        try:
            db.rollback()
        except Exception:
            pass
        # Surface the failure instead of silently dropping the audit entry. A
        # missing/partial audit trail is a security-relevant event and must be
        # visible in the server logs for operators to investigate.
        logger.error(
            "Audit log write FAILED (action=%s, actor_type=%s): %s",
            action,
            actor_type,
            exc,
            exc_info=True,
        )
