"""
SQLAlchemy database connection configuration.

Uses pydantic-settings for environment variable management,
SQLAlchemy 2.0 DeclarativeBase for ORM models, and provides
a FastAPI dependency for database sessions.
"""

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


# Placeholder / obviously-insecure secret values that must never be used.
_INSECURE_SECRETS = {"", "change-this-secret-key-in-production"}


class Settings(BaseSettings):
    """Application settings loaded from environment / .env file.

    Security hardening (S1): ``database_url`` and ``secret_key`` are REQUIRED
    and have no fallback defaults. If they are missing (or the secret is weak)
    the application fails fast at startup instead of silently running with an
    insecure/placeholder configuration.
    """

    # Required — no default. Missing value -> ValidationError at startup.
    database_url: str
    secret_key: str
    access_token_expire_minutes: int = 1440  # 24 hours

    # When True, the password-reset token is returned in the forgot-password
    # response body (dev / no-SMTP only). Default False: in production the
    # token must never leave the server.
    dev_return_reset_token: bool = False

    # CORS allowlist (S2). Credentials-enabled requests cannot use "*", so an
    # explicit comma-separated allowlist is required. Override via env
    # CORS_ORIGINS. Defaults cover local dev (3000/3001) and single-process
    # deployment (127.0.0.1:8000).
    cors_origins: str = (
        "http://localhost:3000,http://localhost:3001,"
        "http://127.0.0.1:8000,http://localhost:8000"
    )

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("secret_key")
    @classmethod
    def _validate_secret_key(cls, v: str) -> str:
        if v in _INSECURE_SECRETS or len(v) < 32:
            raise ValueError(
                "SECRET_KEY must be a strong random value (>= 32 chars) and "
                "must not use the placeholder default. Generate one with: "
                'python -c "import secrets; print(secrets.token_urlsafe(48))"'
            )
        return v

    @field_validator("database_url")
    @classmethod
    def _validate_database_url(cls, v: str) -> str:
        if not v or "://" not in v:
            raise ValueError(
                "DATABASE_URL must be a valid SQLAlchemy connection URL, e.g. "
                "mysql+pymysql://user:password@host:3306/dbname"
            )
        return v

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse the comma-separated CORS allowlist into a clean list."""
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()

# SQLAlchemy engine with connection pooling and pre-ping
engine = create_engine(
    settings.database_url,
    pool_pre_ping=True,
    pool_recycle=3600,
    echo=False,
)

# Session factory
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    """Declarative base class for all ORM models."""

    pass


def get_db():
    """FastAPI dependency that yields a database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
