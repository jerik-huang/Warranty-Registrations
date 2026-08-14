"""
SQLAlchemy ORM models for the warranty registration system.

Tables:
    - admin_users:             Administrator accounts
    - form_fields:             Dynamic form field definitions
    - field_options:           Options for select-type form fields
    - warranty_registrations:  Submitted warranty registrations
"""

from datetime import datetime
from typing import Optional

from sqlalchemy import (
    String,
    Boolean,
    Integer,
    Text,
    DateTime,
    ForeignKey,
    UniqueConstraint,
    Index,
    JSON,
    func,
)
from sqlalchemy.orm import relationship, Mapped, mapped_column

from app.database import Base


class AdminUser(Base):
    """Administrator user for the admin panel."""

    __tablename__ = "admin_users"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(
        String(100), unique=True, nullable=False, index=True
    )
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    role_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("roles.id", ondelete="SET NULL"), nullable=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.now, server_default=func.now(), nullable=False
    )

    # Relationship to the assigned role (resolved via role_id).
    role: Mapped[Optional["Role"]] = relationship("Role")


class FormField(Base):
    """A configurable form field shown on the warranty registration form."""

    __tablename__ = "form_fields"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    field_key: Mapped[str] = mapped_column(
        String(100), unique=True, nullable=False, index=True
    )
    label: Mapped[str] = mapped_column(String(255), nullable=False)
    field_type: Mapped[str] = mapped_column(String(50), nullable=False)
    required: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    placeholder: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    help_text: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.now, server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.now,
        server_default=func.now(),
        onupdate=datetime.now,
        nullable=False,
    )

    # Relationship to options (ordered by sort_order)
    options: Mapped[list["FieldOption"]] = relationship(
        back_populates="field",
        cascade="all, delete-orphan",
        order_by="FieldOption.sort_order",
    )


class FieldOption(Base):
    """An option for a select-type form field."""

    __tablename__ = "field_options"
    __table_args__ = (
        UniqueConstraint("field_id", "option_value", name="uk_field_option"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    field_id: Mapped[int] = mapped_column(
        ForeignKey("form_fields.id", ondelete="CASCADE"), nullable=False, index=True
    )
    option_value: Mapped[str] = mapped_column(String(255), nullable=False)
    option_label: Mapped[str] = mapped_column(String(255), nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.now, server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.now,
        server_default=func.now(),
        onupdate=datetime.now,
        nullable=False,
    )

    # Relationship back to the parent field
    field: Mapped["FormField"] = relationship(back_populates="options")


class WarrantyRegistration(Base):
    """A submitted warranty registration."""

    __tablename__ = "warranty_registrations"
    __table_args__ = (
        Index("idx_name", "name"),
        Index("idx_email", "email"),
        Index("idx_phone", "phone"),
        Index("idx_platform_value", "platform_value"),
        Index("idx_product_value", "product_value"),
        Index("idx_sn_code", "sn_code"),
        Index("idx_created_at", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    phone: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    platform_value: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    product_value: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    sn_code: Mapped[Optional[str]] = mapped_column(
        String(255), nullable=True, unique=True
    )
    answers_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    user_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.now, server_default=func.now(), nullable=False
    )


class AuditLog(Base):
    """An append-only audit record of sensitive operations (who/what/when/where)."""

    __tablename__ = "audit_logs"
    __table_args__ = (
        Index("idx_audit_created_at", "created_at"),
        Index("idx_audit_actor", "actor_type", "actor_id"),
        Index("idx_audit_action", "action"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    actor_type: Mapped[str] = mapped_column(String(16), nullable=False)  # admin / user / system
    actor_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    actor_name: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    target_type: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    target_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    summary: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    detail_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    ip: Mapped[Optional[str]] = mapped_column(String(45), nullable=True)
    user_agent: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.now, server_default=func.now(), nullable=False
    )


class Role(Base):
    """A role groups a set of permission codes."""

    __tablename__ = "roles"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    is_system: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.now, server_default=func.now(), nullable=False
    )


class RolePermission(Base):
    """Maps a permission code to a role (many-to-many join)."""

    __tablename__ = "role_permissions"
    __table_args__ = (
        UniqueConstraint("role_id", "permission_code", name="uk_role_permission"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    role_id: Mapped[int] = mapped_column(
        ForeignKey("roles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    permission_code: Mapped[str] = mapped_column(String(100), nullable=False)


class User(Base):
    """A regular end-user account (optional account layer on top of anonymous submission).

    Completely isolated from admin_users: separate table, separate JWT
    (sub="user:<id>"), separate API prefix (/api/auth vs /api/admin).
    """

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(
        String(255), unique=True, nullable=False, index=True
    )
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    display_name: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    # User-provided phone, collected at registration. Reused to pre-fill the
    # warranty form (placeholder) and to default warranty name/email/phone on
    # submit when the logged-in user leaves those fields unchanged.
    phone: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="active", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.now, server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.now,
        server_default=func.now(),
        onupdate=datetime.now,
        nullable=False,
    )


class UserToken(Base):
    """One-time token for email verification / password reset (站内版).

    No email/SMTP channel is configured yet, so the token is returned to the
    client directly. Once SMTP is available the same token would be emailed.
    """

    __tablename__ = "user_tokens"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    token_type: Mapped[str] = mapped_column(String(16), nullable=False)  # verify_email / reset_password
    token: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    used_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.now, server_default=func.now(), nullable=False
    )


class ApprovalRequest(Base):
    """A pending change request that must be approved before it affects data.

    Every data-changing operation on roles / permissions / admin accounts is
    captured here as a pending request (status='pending'). The actual target
    tables (roles, role_permissions, admin_users) are NOT mutated until a
    super_admin approves the request via POST /api/admin/approval-requests/{id}/approve.

    This enforces the "submit first, execute only after approval" rule: a write
    operation never touches system data until it has been approved.
    """

    __tablename__ = "approval_requests"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    # Who submitted the request.
    requester_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("admin_users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    requester_name: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)

    # What kind of change this request represents.
    action_type: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    # Machine-readable payload describing the change to apply on approval.
    payload: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    # Human-readable summary for the approver (<=255 chars).
    summary: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    # Lifecycle status.
    status: Mapped[str] = mapped_column(
        String(16), default="pending", nullable=False, index=True
    )  # pending | approved | rejected

    # Who approved/rejected (set on review).
    reviewer_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("admin_users.id", ondelete="SET NULL"), nullable=True
    )
    reviewer_name: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    review_note: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)

    # Optional reference to the affected object (for display / traceability).
    target_type: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    target_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.now, server_default=func.now(), nullable=False
    )


class TokenBlacklist(Base):
    """Server-side JWT revocation list (U11).

    A logged-out or otherwise invalidated token's ``jti`` is recorded here so
    that even a still-valid (unexpired) token is rejected by get_current_*.
    Rows can be periodically purged once ``expires_at`` has passed.
    """

    __tablename__ = "token_blacklist"

    jti: Mapped[str] = mapped_column(String(64), primary_key=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.now, server_default=func.now(), nullable=False
    )


class AccountTokenVersion(Base):
    """Per-account token version counter (U11).

    Every issued token carries the account's current version (``tv``). When a
    credential change occurs (e.g. password reset) the version is bumped, which
    invalidates all previously issued tokens for that account.
    """

    __tablename__ = "account_token_versions"

    subject: Mapped[str] = mapped_column(String(128), primary_key=True)
    version: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.now,
        server_default=func.now(),
        onupdate=datetime.now,
        nullable=False,
    )
