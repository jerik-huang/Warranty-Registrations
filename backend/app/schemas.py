"""
Pydantic schemas (request / response models) for the warranty registration API.
"""

import json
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
