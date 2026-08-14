"""
Authentication routes: login and logout.

Login uses OAuth2PasswordRequestForm (application/x-www-form-urlencoded)
so it is compatible with FastAPI's Swagger UI "Authorize" button.
"""

from fastapi import APIRouter, Depends, HTTPException, status, Request
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.audit import record_audit
from app.auth import (
    create_access_token,
    get_account_version,
    get_current_admin,
    oauth2_scheme,
    revoke_token_by_raw,
    verify_password,
)
from app.database import get_db
from app.models import AdminUser
from app.ratelimit import rate_limit
from app.rbac import get_admin_role_info
from app.schemas import Token

router = APIRouter()


@router.post(
    "/api/admin/login",
    response_model=Token,
    summary="Admin login",
    dependencies=[Depends(rate_limit(10, 60, "admin_login"))],
)
def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
    request: Request = None,
):
    """
    Authenticate an admin user and return a JWT access token.

    The request body must be form-encoded with fields:
      - username
      - password
    """
    admin = (
        db.query(AdminUser)
        .filter(AdminUser.username == form_data.username)
        .first()
    )
    if not admin or not admin.enabled:
        record_audit(
            db, request, "admin.login.failed",
            actor_type="admin",
            actor_id=admin.id if admin else None,
            actor_name=form_data.username,
            target_type="admin_user",
            target_id=admin.id if admin else None,
            summary=f"Failed login for '{form_data.username}' (unknown username or disabled account)",
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not verify_password(form_data.password, admin.password_hash):
        record_audit(
            db, request, "admin.login.failed",
            actor_type="admin",
            actor_id=admin.id,
            actor_name=admin.username,
            target_type="admin_user",
            target_id=admin.id,
            summary=f"Failed login for '{admin.username}' (wrong password)",
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    record_audit(
        db, request, "admin.login",
        actor_type="admin",
        actor_id=admin.id,
        actor_name=admin.username,
        target_type="admin_user",
        target_id=admin.id,
        summary=f"Admin '{admin.username}' logged in",
    )
    access_token = create_access_token(
        data={"sub": admin.username},
        version=get_account_version(db, admin.username),
    )
    role_code, perms = get_admin_role_info(admin, db)
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "role": role_code,
        "permissions": sorted(perms),
    }


@router.post("/api/admin/logout", summary="Admin logout (revoke current token)")
def logout(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
):
    """
    Revoke the caller's JWT so it can no longer be used, even before expiry
    (U11). The client should also discard the token from local storage.
    """
    revoke_token_by_raw(db, token)
    return {"message": "Logged out successfully"}
