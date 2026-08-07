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
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, server_default=func.now(), nullable=False
    )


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
        DateTime, default=datetime.utcnow, server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        server_default=func.now(),
        onupdate=datetime.utcnow,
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
        DateTime, default=datetime.utcnow, server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        server_default=func.now(),
        onupdate=datetime.utcnow,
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
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, server_default=func.now(), nullable=False
    )
