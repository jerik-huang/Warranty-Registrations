"""
Authentication routes: login and logout.

Login uses OAuth2PasswordRequestForm (application/x-www-form-urlencoded)
so it is compatible with FastAPI's Swagger UI "Authorize" button.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.auth import create_access_token, verify_password
from app.database import get_db
from app.models import AdminUser
from app.schemas import Token

router = APIRouter()


@router.post("/api/admin/login", response_model=Token, summary="Admin login")
def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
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
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not verify_password(form_data.password, admin.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    access_token = create_access_token(data={"sub": admin.username})
    return {"access_token": access_token, "token_type": "bearer"}


@router.post("/api/admin/logout", summary="Admin logout")
def logout():
    """
    Logout endpoint.

    Since JWT is stateless, the server does not maintain session state.
    The client should discard the token.  This endpoint exists for
    API completeness and returns a success message.
    """
    return {"message": "Logged out successfully"}
