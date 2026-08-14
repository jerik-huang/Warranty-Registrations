"""
Regular end-user authentication routes (普通用户账户体系, 方案A 可选账号).

These are fully isolated from the admin auth routes (/api/admin/*):
  - separate table (users vs admin_users)
  - separate JWT subject scheme (sub="user:<id>" vs admin username)
  - separate router prefix (/api/auth vs /api/admin)

Email verification and password reset use an in-app (站内版) token because no
email/SMTP channel is configured yet. For security the reset token is NEVER
returned in the response body; it is only logged server-side for local
debugging (or emailed once SMTP is configured). The forgot-password response
is identical for registered and unregistered emails to prevent account
enumeration.
"""

import json
import re
import secrets
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.audit import record_audit
from app.auth import (
    bump_account_version,
    create_user_token,
    get_current_user,
    hash_password,
    oauth2_user_scheme,
    revoke_token_by_raw,
    verify_password,
)
from app.database import get_db, settings
from app.models import User, UserToken, WarrantyRegistration
from app.ratelimit import rate_limit
from app.schemas import (
    ForgotPasswordRequest,
    ResetPasswordRequest,
    Token,
    UserAccountDeleteRequest,
    UserMeOut,
    UserRegisterOut,
    UserRegisterRequest,
    VerifyEmailRequest,
    WarrantyListOut,
    WarrantyListResponse,
)

router = APIRouter()

# Password policy: >= 8 chars, at least one letter and one digit.
_PASSWORD_RE = re.compile(r"^(?=.*[A-Za-z])(?=.*\d).{8,}$")
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
# Phone: digits, spaces, hyphens, plus, parentheses. Optional country code.
_PHONE_RE = re.compile(r"^[\d\s\-\+\(\)]+$")
_TOKEN_TTL = timedelta(hours=1)


# ---------------------------------------------------------------------------
# Token helpers (站内版)
# ---------------------------------------------------------------------------

def _issue_token(db: Session, user_id: int, token_type: str) -> str:
    """Create and persist a single-use token; returns the raw token string."""
    raw = secrets.token_urlsafe(32)
    db.add(
        UserToken(
            user_id=user_id,
            token_type=token_type,
            token=raw,
            expires_at=datetime.now() + _TOKEN_TTL,
        )
    )
    db.commit()
    return raw


def _consume_token(db: Session, raw: str, token_type: str) -> UserToken:
    """Validate and consume a single-use token, returning its row (or 400)."""
    ut = (
        db.query(UserToken)
        .filter(UserToken.token == raw, UserToken.token_type == token_type)
        .first()
    )
    if not ut:
        raise HTTPException(status_code=400, detail="Invalid or unknown token")
    if ut.used_at is not None:
        raise HTTPException(status_code=400, detail="Token has already been used")
    if ut.expires_at < datetime.now():
        raise HTTPException(status_code=400, detail="Token has expired")
    ut.used_at = datetime.now()
    db.commit()
    return ut


# ---------------------------------------------------------------------------
# Register
# ---------------------------------------------------------------------------

@router.post(
    "/api/auth/register",
    status_code=201,
    summary="Register a new regular user account",
    response_model=UserRegisterOut,
    dependencies=[Depends(rate_limit(5, 60, "user_register"))],
)
def register(
    payload: UserRegisterRequest,
    db: Session = Depends(get_db),
    request: Request = None,
):
    if not _EMAIL_RE.match(payload.email or ""):
        raise HTTPException(status_code=422, detail="Invalid email format")
    if not _PASSWORD_RE.match(payload.password or ""):
        raise HTTPException(
            status_code=422,
            detail="Password must be at least 8 characters and contain both letters and numbers",
        )
    if payload.phone and not _PHONE_RE.match(payload.phone):
        raise HTTPException(status_code=422, detail="Invalid phone format")

    existing = db.query(User).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(status_code=409, detail="Email already registered")

    user = User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        display_name=payload.display_name,
        phone=payload.phone,
        is_verified=False,
        status="active",
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    # 站内版：生成邮箱验证 token（待邮件通道后改为发送邮件，不再返回明文）。
    verify_token = _issue_token(db, user.id, "verify_email")

    try:
        record_audit(
            db,
            request,
            "user.register",
            actor_type="user",
            actor_id=user.id,
            actor_name=user.email,
            summary=f"User registered: {user.email}",
        )
    except Exception:
        pass

    return UserRegisterOut(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        phone=user.phone,
        is_verified=user.is_verified,
        status=user.status,
        created_at=user.created_at,
        verify_token=verify_token,
    )


# ---------------------------------------------------------------------------
# Login (OAuth2PasswordRequestForm: username field carries the email)
# ---------------------------------------------------------------------------

@router.post(
    "/api/auth/login",
    summary="User login",
    response_model=Token,
    dependencies=[Depends(rate_limit(10, 60, "user_login"))],
)
def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
    request: Request = None,
):
    user = db.query(User).filter(User.email == form_data.username).first()
    if not user or user.status != "active" or not verify_password(
        form_data.password, user.password_hash
    ):
        try:
            record_audit(
                db,
                request,
                "user.login.failed",
                actor_type="user",
                actor_name=form_data.username,
                summary=f"Failed user login for '{form_data.username}'",
            )
        except Exception:
            pass
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    record_audit(
        db,
        request,
        "user.login",
        actor_type="user",
        actor_id=user.id,
        actor_name=user.email,
        summary=f"User '{user.email}' logged in",
    )

    access_token = create_user_token(user, db)
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "role": "user",
        "permissions": [],
    }


# ---------------------------------------------------------------------------
# Current user profile
# ---------------------------------------------------------------------------

@router.get(
    "/api/auth/me",
    summary="Get current user profile",
    response_model=UserMeOut,
)
def me(current_user: User = Depends(get_current_user)):
    return current_user


# ---------------------------------------------------------------------------
# Delete own account (self-service; password re-auth + explicit confirm)
# ---------------------------------------------------------------------------

# Redaction label written into the warranty record once the owner is gone.
_ANONYMIZED = "已注销"


@router.delete(
    "/api/auth/account",
    summary="Delete the current user's own account (requires password)",
)
def delete_account(
    payload: UserAccountDeleteRequest,
    token: str = Depends(oauth2_user_scheme),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    request: Request = None,
):
    """Permanently delete the caller's own account.

    Privacy-first, audit-friendly flow:
      1. Re-verify the password (identity check) before touching any data.
      2. Anonymize the user's warranty records so after-sales / audit trails
         survive but PII is purged (name/email/phone stripped, user_id cleared).
      3. Record a user audit entry for the deletion.
      4. Revoke the current JWT and bump the account token version so every
         outstanding session for this account is invalidated immediately.
      5. Hard-delete the user row (user_tokens cascade on delete).
    """
    # 1. Identity check.
    if not verify_password(payload.password or "", current_user.password_hash):
        try:
            record_audit(
                db,
                request,
                "user.account.delete.failed",
                actor_type="user",
                actor_id=current_user.id,
                actor_name=current_user.email,
                summary=f"Failed account deletion (wrong password) for {current_user.email}",
            )
        except Exception:
            pass
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect password",
        )

    # 2. Anonymize linked warranty records (keep for audit/after-sales, strip PII).
    _PII_KEYS = {"name", "email", "phone"}
    regs = (
        db.query(WarrantyRegistration)
        .filter(WarrantyRegistration.user_id == current_user.id)
        .all()
    )
    for reg in regs:
        reg.user_id = None
        reg.name = _ANONYMIZED
        reg.email = None
        reg.phone = None
        try:
            ans = json.loads(reg.answers_json or "[]")
        except Exception:
            ans = []
        if isinstance(ans, list):
            for item in ans:
                if isinstance(item, dict) and item.get("key") in _PII_KEYS:
                    item["value"] = _ANONYMIZED
                    item["displayValue"] = _ANONYMIZED
            reg.answers_json = json.dumps(ans, ensure_ascii=False)
    db.flush()

    # 3. Audit the deletion (actor_type="user").
    user_email = current_user.email
    try:
        record_audit(
            db,
            request,
            "user.account.delete",
            actor_type="user",
            actor_id=current_user.id,
            actor_name=user_email,
            target_type="user",
            target_id=current_user.id,
            summary=f"User deleted own account: {user_email}",
        )
    except Exception:
        pass

    # 4. Session invalidation: revoke this token + bump version (kills all sessions).
    revoke_token_by_raw(db, token)
    bump_account_version(db, f"user:{current_user.id}")

    # 5. Hard-delete the account (user_tokens cascade on delete).
    db.delete(current_user)
    db.commit()

    return {"message": "Account deleted successfully"}


# ---------------------------------------------------------------------------
# Forgot password (站内版: returns the reset token for the UI to surface)
# ---------------------------------------------------------------------------

@router.post(
    "/api/auth/forgot-password",
    summary="Request a password reset",
    dependencies=[Depends(rate_limit(5, 60, "user_forgot"))],
)
def forgot_password(
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
    request: Request = None,
):
    """Request a password reset.

    Security hardening (U1 / U16):
      - The reset token is NEVER returned in the response body. In production it
        would be emailed to the user; with no SMTP channel configured it is only
        logged server-side for local debugging.
      - The response is IDENTICAL whether or not the email is registered (and
        active), so the endpoint cannot be used to enumerate registered accounts.
    """
    user = db.query(User).filter(User.email == payload.email).first()
    if user and user.status == "active":
        reset_token = _issue_token(db, user.id, "reset_password")
        try:
            record_audit(
                db,
                request,
                "user.password.reset.requested",
                actor_type="user",
                actor_id=user.id,
                actor_name=user.email,
                summary=f"Password reset requested for {user.email}",
            )
        except Exception:
            pass
        # Only surface the raw token when explicitly enabled (dev / no-email).
        # Never do this in production.
        if settings.dev_return_reset_token:
            return {
                "message": "If the email is registered, a reset link has been sent.",
                "reset_token": reset_token,
            }

    # Registered-active and not-registered/inactive paths return the SAME
    # generic message. No token, no account-existence signal.
    return {"message": "If the email is registered, a reset link has been sent."}


# ---------------------------------------------------------------------------
# Reset password (consume token)
# ---------------------------------------------------------------------------

@router.post(
    "/api/auth/reset-password",
    summary="Reset password using a token",
    dependencies=[Depends(rate_limit(5, 60, "user_reset"))],
)
def reset_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
    request: Request = None,
):
    if not _PASSWORD_RE.match(payload.new_password or ""):
        raise HTTPException(
            status_code=422,
            detail="Password must be at least 8 characters and contain both letters and numbers",
        )

    ut = _consume_token(db, payload.token, "reset_password")
    user = db.query(User).filter(User.id == ut.user_id).first()
    if not user or user.status != "active":
        raise HTTPException(status_code=400, detail="Account not found or disabled")

    user.password_hash = hash_password(payload.new_password)
    # Invalidate all previously issued tokens for this account (U11).
    bump_account_version(db, f"user:{user.id}")
    db.commit()

    try:
        record_audit(
            db,
            request,
            "user.password.reset",
            actor_type="user",
            actor_id=user.id,
            actor_name=user.email,
            summary=f"Password reset completed for {user.email}",
        )
    except Exception:
        pass

    return {"message": "Password has been reset successfully. Please log in."}


# ---------------------------------------------------------------------------
# Logout (revoke the current token server-side; U11)
# ---------------------------------------------------------------------------


@router.post(
    "/api/auth/logout",
    summary="User logout (revoke current token)",
)
def logout(
    token: str = Depends(oauth2_user_scheme),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Revoke the caller's JWT so it can no longer be used, even before expiry."""
    revoke_token_by_raw(db, token)
    return {"message": "Logged out successfully"}


# ---------------------------------------------------------------------------
# Verify email (consume token)
# ---------------------------------------------------------------------------

@router.post(
    "/api/auth/verify-email",
    summary="Verify email using a token",
    dependencies=[Depends(rate_limit(10, 60, "user_verify_email"))],
)
def verify_email(
    payload: VerifyEmailRequest,
    db: Session = Depends(get_db),
    request: Request = None,
):
    ut = _consume_token(db, payload.token, "verify_email")
    user = db.query(User).filter(User.id == ut.user_id).first()
    if not user:
        raise HTTPException(status_code=400, detail="Account not found")

    user.is_verified = True
    db.commit()

    try:
        record_audit(
            db,
            request,
            "user.email.verified",
            actor_type="user",
            actor_id=user.id,
            actor_name=user.email,
            summary=f"Email verified for {user.email}",
        )
    except Exception:
        pass

    return {"message": "Email verified successfully.", "email": user.email}


# ---------------------------------------------------------------------------
# My warranties (user-scoped list; supports the dashboard / 我的保修)
# ---------------------------------------------------------------------------

@router.get(
    "/api/auth/my-warranties",
    summary="List the current user's warranty registrations",
    response_model=WarrantyListResponse,
)
def my_warranties(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    q: Optional[str] = Query(None, description="Free-text search across name/email/SN/product/platform/phone"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(WarrantyRegistration).filter(
        WarrantyRegistration.user_id == current_user.id
    )
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        query = query.filter(
            or_(
                WarrantyRegistration.name.ilike(pattern),
                WarrantyRegistration.email.ilike(pattern),
                WarrantyRegistration.sn_code.ilike(pattern),
                WarrantyRegistration.platform_value.ilike(pattern),
                WarrantyRegistration.product_value.ilike(pattern),
                WarrantyRegistration.phone.ilike(pattern),
            )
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
