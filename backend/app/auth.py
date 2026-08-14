"""
Authentication utilities: password hashing (bcrypt direct call),
JWT token generation (python-jose), and the get_current_admin dependency.

Removed passlib dependency for Python 3.13 compatibility.
Uses bcrypt library directly.
"""

from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
import uuid
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import jwt, JWTError
from sqlalchemy.orm import Session

from app.database import settings, get_db
from app.models import AccountTokenVersion, AdminUser, TokenBlacklist, User

# OAuth2 token scheme - points to the admin login endpoint
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/admin/login")

# OAuth2 token scheme for regular end-users - points to the user login endpoint.
# Distinct scheme/URL keeps admin and user tokens fully isolated.
# auto_error=False so optional endpoints (public warranty submit) can fall back
# to anonymous when no token is present.
oauth2_user_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


def hash_password(password: str) -> str:
    """Hash a plaintext password using bcrypt."""
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plaintext password against a bcrypt hash."""
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            hashed_password.encode("utf-8"),
        )
    except (ValueError, TypeError):
        return False


def create_access_token(
    data: dict,
    expires_delta: Optional[timedelta] = None,
    jti: Optional[str] = None,
    version: Optional[int] = None,
) -> str:
    """
    Create a JWT access token.

    Args:
        data:           Dictionary to encode (must include "sub").
        expires_delta:  Optional override for expiration duration.
        jti:            Token id (used for server-side revocation). Auto-generated
                        when not supplied.
        version:        Account token version (used to invalidate tokens after a
                        credential change). When None the token is "legacy" and
                        only rejected once the account's stored version > 0.
    """
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta
        if expires_delta is not None
        else timedelta(minutes=settings.access_token_expire_minutes)
    )
    to_encode.update({"exp": expire})
    to_encode["jti"] = jti or uuid.uuid4().hex
    if version is not None:
        to_encode["tv"] = version
    encoded_jwt = jwt.encode(to_encode, settings.secret_key, algorithm="HS256")
    return encoded_jwt


# ---------------------------------------------------------------------------
# Token versioning & revocation (U11)
# ---------------------------------------------------------------------------


def get_account_version(db: Session, subject: str) -> int:
    """Return the current token version for an account subject (default 0)."""
    row = (
        db.query(AccountTokenVersion)
        .filter(AccountTokenVersion.subject == subject)
        .first()
    )
    return row.version if row else 0


def bump_account_version(db: Session, subject: str) -> int:
    """Increment (and persist) the token version for an account.

    Returns the new version. Any token issued before this bump (with an older
    ``tv``) becomes invalid on the next validation.
    """
    row = (
        db.query(AccountTokenVersion)
        .filter(AccountTokenVersion.subject == subject)
        .first()
    )
    if row is None:
        row = AccountTokenVersion(subject=subject, version=1)
        db.add(row)
    else:
        row.version += 1
    db.commit()
    return row.version


def is_jti_revoked(db: Session, jti: str) -> bool:
    """True if the token id is present in the server-side blacklist."""
    if not jti:
        return False
    return (
        db.query(TokenBlacklist).filter(TokenBlacklist.jti == jti).first()
        is not None
    )


def revoke_token_by_raw(db: Session, raw_token: str) -> None:
    """Insert a token's jti into the blacklist so it is rejected hereafter.

    Used by the logout endpoints. Safe to call with an already-revoked or
    legacy (no-jti) token.
    """
    try:
        payload = jwt.decode(raw_token, settings.secret_key, algorithms=["HS256"])
    except JWTError:
        return
    jti = payload.get("jti")
    if not jti:
        return
    if is_jti_revoked(db, jti):
        return
    exp = payload.get("exp")
    expires_at = (
        datetime.fromtimestamp(exp, tz=timezone.utc)
        if exp
        else datetime.now(timezone.utc) + timedelta(days=2)
    )
    db.add(TokenBlacklist(jti=jti, expires_at=expires_at))
    db.commit()


def _check_token_liveness(db: Session, payload: dict, credentials_exception):
    """Raise 401 if the token was revoked (jti) or superseded (version)."""
    jti = payload.get("jti")
    if is_jti_revoked(db, jti):
        raise credentials_exception
    sub = payload.get("sub")
    tv = payload.get("tv")
    stored = get_account_version(db, sub) if sub else 0
    if tv is None:
        # Legacy token: only acceptable while no version has been issued yet.
        if stored > 0:
            raise credentials_exception
    elif tv != stored:
        raise credentials_exception


def get_current_admin(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> AdminUser:
    """
    FastAPI dependency that validates the JWT token and returns the
    corresponding AdminUser.  Raises 401 if the token is invalid or
    the user is disabled / not found.
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=["HS256"])
        username: Optional[str] = payload.get("sub")
        if username is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    # Server-side revocation / version check (U11).
    _check_token_liveness(db, payload, credentials_exception)

    admin = (
        db.query(AdminUser)
        .filter(AdminUser.username == username, AdminUser.enabled == True)
        .first()
    )
    if admin is None:
        raise credentials_exception
    return admin


def create_user_token(user: User, db: Optional[Session] = None) -> str:
    """Create a JWT for a regular end-user. The subject encodes the user id as
    ``user:<id>`` so it is unambiguously distinct from admin tokens.

    When ``db`` is provided the token carries the account's current token
    version so a later password reset invalidates it.
    """
    subject = f"user:{user.id}"
    version = get_account_version(db, subject) if db is not None else None
    return create_access_token(data={"sub": subject}, version=version)


def get_current_user(
    token: str = Depends(oauth2_user_scheme),
    db: Session = Depends(get_db),
) -> User:
    """
    Validate a regular-user JWT and return the corresponding User.
    Raises 401 if the token is invalid, not a user token, or the user is gone.
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if not token:
        raise credentials_exception
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=["HS256"])
        sub: Optional[str] = payload.get("sub")
        if not sub or not sub.startswith("user:"):
            raise credentials_exception
        user_id = int(sub.split(":", 1)[1])
    except (JWTError, ValueError, IndexError):
        raise credentials_exception

    # Server-side revocation / version check (U11).
    _check_token_liveness(db, payload, credentials_exception)

    user = (
        db.query(User)
        .filter(User.id == user_id, User.status == "active")
        .first()
    )
    if user is None:
        raise credentials_exception
    return user


def get_current_user_optional(
    token: str = Depends(oauth2_user_scheme),
    db: Session = Depends(get_db),
) -> Optional[User]:
    """
    Like get_current_user but never raises: returns the User when a valid
    user token is present, otherwise None. Used by the public warranty
    submission endpoint so logged-in users have their record linked while
    anonymous submissions remain allowed.
    """
    if not token:
        return None
    try:
        return get_current_user(token, db)
    except HTTPException:
        return None
