"""
Pydantic schemas (request / response models) for the warranty registration API.
"""

import json
import re
from datetime import datetime
from enum import Enum
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, field_validator


# ---------------------------------------------------------------------------
# Enums
# ---------------------------------------------------------------------------

class FieldType(str, Enum):
    text = "text"
    textarea = "textarea"
    email = "email"
    phone = "phone"
    single_select = "single_select"
    multi_select = "multi_select"


# ---------------------------------------------------------------------------
# Auth schemas
# ---------------------------------------------------------------------------

class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: Optional[str] = None
    permissions: list[str] = []


class LoginRequest(BaseModel):
    username: str
    password: str


# ---------------------------------------------------------------------------
# Field option schemas
# ---------------------------------------------------------------------------

class FieldOptionCreate(BaseModel):
    option_value: str
    option_label: str
    enabled: bool = True
    sort_order: int = 0


class FieldOptionUpdate(BaseModel):
    option_label: Optional[str] = None
    enabled: Optional[bool] = None
    sort_order: Optional[int] = None


class FieldOptionOut(BaseModel):
    id: int
    field_id: int
    option_value: str
    option_label: str
    enabled: bool
    sort_order: int
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# Form field schemas
# ---------------------------------------------------------------------------

class FormFieldCreate(BaseModel):
    field_key: str
    label: str
    field_type: FieldType
    required: bool = False
    enabled: bool = True
    sort_order: int = 0
    placeholder: Optional[str] = None
    help_text: Optional[str] = None


class FormFieldUpdate(BaseModel):
    label: Optional[str] = None
    field_type: Optional[FieldType] = None
    required: Optional[bool] = None
    enabled: Optional[bool] = None
    sort_order: Optional[int] = None
    placeholder: Optional[str] = None
    help_text: Optional[str] = None


class FormFieldOut(BaseModel):
    id: int
    field_key: str
    label: str
    field_type: str
    required: bool
    enabled: bool
    sort_order: int
    placeholder: Optional[str] = None
    help_text: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    options: list[FieldOptionOut] = []

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# Warranty schemas
# ---------------------------------------------------------------------------

class WarrantySubmit(BaseModel):
    """Public submission payload – a dictionary of field_key -> value."""
    answers: dict[str, Any]


class WarrantyListOut(BaseModel):
    id: int
    name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    platform_value: Optional[str] = None
    product_value: Optional[str] = None
    sn_code: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class WarrantyUpdate(BaseModel):
    """Admin update payload for a warranty registration.

    All dedicated-column fields are optional. `answers_json` is an optional
    full replacement of the stored answer snapshot (a list of
    {key, label, value, displayValue} dicts). When provided it drives both the
    snapshot and the synced dedicated columns.
    """

    name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    platform_value: Optional[str] = None
    product_value: Optional[str] = None
    sn_code: Optional[str] = None
    answers_json: Optional[Any] = None


class WarrantyDetailOut(BaseModel):
    id: int
    name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    platform_value: Optional[str] = None
    product_value: Optional[str] = None
    sn_code: Optional[str] = None
    answers_json: Optional[Any] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @field_validator("answers_json", mode="before")
    @classmethod
    def parse_answers_json(cls, v):
        """Parse the JSON string stored in the database into a list."""
        if isinstance(v, str):
            try:
                return json.loads(v)
            except (json.JSONDecodeError, TypeError):
                return []
        return v


class WarrantyQuery(BaseModel):
    """Pagination and filtering parameters for listing warranties."""
    page: int = 1
    page_size: int = 10
    keyword: Optional[str] = None
    platform: Optional[str] = None
    product: Optional[str] = None
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None


class WarrantyListResponse(BaseModel):
    """Paginated response wrapper for warranty listings."""
    total: int
    page: int
    page_size: int
    items: list[WarrantyListOut]


# ---------------------------------------------------------------------------
# Audit log schemas
# ---------------------------------------------------------------------------

class AuditLogOut(BaseModel):
    id: int
    actor_type: str
    actor_id: Optional[int] = None
    actor_name: Optional[str] = None
    action: str
    target_type: Optional[str] = None
    target_id: Optional[str] = None
    summary: Optional[str] = None
    detail_json: Optional[Any] = None
    ip: Optional[str] = None
    user_agent: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @field_validator("detail_json", mode="before")
    @classmethod
    def parse_detail_json(cls, v):
        """Parse the JSON string stored in the DB into a Python object."""
        if isinstance(v, str):
            try:
                return json.loads(v)
            except (json.JSONDecodeError, TypeError):
                return None
        return v


class AuditLogListResponse(BaseModel):
    """Paginated response wrapper for audit-log listings."""
    total: int
    page: int
    page_size: int
    items: list[AuditLogOut]


# ---------------------------------------------------------------------------
# Regular user (普通用户) schemas
# ---------------------------------------------------------------------------

class UserRegisterRequest(BaseModel):
    """Public registration payload for a regular end-user account."""
    email: str
    password: str
    display_name: Optional[str] = None
    phone: Optional[str] = None

    @field_validator("email")
    @classmethod
    def _validate_email(cls, v: str) -> str:
        if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", v or ""):
            raise ValueError("Invalid email format")
        return v


class UserMeOut(BaseModel):
    """The current user's own profile (returned by /api/auth/me)."""
    id: int
    email: str
    display_name: Optional[str] = None
    phone: Optional[str] = None
    is_verified: bool = False
    status: str = "active"
    created_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class UserRegisterOut(BaseModel):
    """Registration response. Includes a dev/站内版 verification token because
    no email channel is configured yet (would be emailed once SMTP is ready)."""
    id: int
    email: str
    display_name: Optional[str] = None
    phone: Optional[str] = None
    is_verified: bool = False
    status: str = "active"
    created_at: Optional[datetime] = None
    verify_token: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class ForgotPasswordRequest(BaseModel):
    email: str


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str


class VerifyEmailRequest(BaseModel):
    token: str


class UserAccountDeleteRequest(BaseModel):
    """Self-service account deletion payload – re-verify password before delete."""

    password: str
