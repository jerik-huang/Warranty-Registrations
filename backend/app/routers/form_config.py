"""
Form configuration routes.

Public endpoints:
    GET /api/form  – Get the public form (enabled fields + enabled options)

Admin endpoints (require authentication):
    GET    /api/admin/form-fields            – List all fields
    POST   /api/admin/form-fields            – Create a new field
    PATCH  /api/admin/form-fields/{id}       – Update / disable a field
    POST   /api/admin/form-fields/{id}/options – Add an option to a field
    PATCH  /api/admin/field-options/{id}     – Update / disable an option
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth import get_current_admin
from app.database import get_db
from app.models import AdminUser, FormField, FieldOption
from app.schemas import (
    FieldOptionCreate,
    FieldOptionOut,
    FieldOptionUpdate,
    FormFieldCreate,
    FormFieldOut,
    FormFieldUpdate,
)

router = APIRouter()


# ---------------------------------------------------------------------------
# Public endpoint
# ---------------------------------------------------------------------------

@router.get("/api/form", summary="Get public form configuration")
def get_public_form(db: Session = Depends(get_db)):
    """
    Return the form configuration for public use.
    Only enabled fields and enabled options are returned,
    sorted by sort_order.
    """
    fields = (
        db.query(FormField)
        .filter(FormField.enabled == True)
        .order_by(FormField.sort_order)
        .all()
    )

    result = []
    for field in fields:
        enabled_options = [
            {
                "id": opt.id,
                "option_value": opt.option_value,
                "option_label": opt.option_label,
                "sort_order": opt.sort_order,
            }
            for opt in field.options
            if opt.enabled
        ]
        result.append(
            {
                "id": field.id,
                "field_key": field.field_key,
                "label": field.label,
                "field_type": field.field_type,
                "required": field.required,
                "sort_order": field.sort_order,
                "placeholder": field.placeholder,
                "help_text": field.help_text,
                "options": enabled_options,
            }
        )
    return result


# ---------------------------------------------------------------------------
# Admin endpoints
# ---------------------------------------------------------------------------

@router.get(
    "/api/admin/form-fields",
    response_model=list[FormFieldOut],
    summary="List all form fields (admin)",
)
def get_all_fields(
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
):
    """Return all form fields (including disabled), sorted by sort_order."""
    fields = (
        db.query(FormField).order_by(FormField.sort_order).all()
    )
    return fields


@router.post(
    "/api/admin/form-fields",
    response_model=FormFieldOut,
    status_code=201,
    summary="Create a new form field (admin)",
)
def create_field(
    field_in: FormFieldCreate,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
):
    """Create a new form field.  field_key must be unique."""
    existing = (
        db.query(FormField)
        .filter(FormField.field_key == field_in.field_key)
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=400,
            detail=f"Field key '{field_in.field_key}' already exists",
        )

    field = FormField(**field_in.model_dump())
    db.add(field)
    db.commit()
    db.refresh(field)
    return field


@router.patch(
    "/api/admin/form-fields/{id}",
    response_model=FormFieldOut,
    summary="Update a form field (admin)",
)
def update_field(
    id: int,
    field_in: FormFieldUpdate,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
):
    """
    Update a form field's attributes or disable it (enabled=false).
    Only provided fields are updated (partial update).
    """
    field = db.query(FormField).filter(FormField.id == id).first()
    if not field:
        raise HTTPException(status_code=404, detail="Field not found")

    update_data = field_in.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(field, key, value)

    db.commit()
    db.refresh(field)
    return field


@router.post(
    "/api/admin/form-fields/{id}/options",
    response_model=FieldOptionOut,
    status_code=201,
    summary="Add an option to a field (admin)",
)
def create_option(
    id: int,
    option_in: FieldOptionCreate,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
):
    """Add a new option to an existing select-type field."""
    field = db.query(FormField).filter(FormField.id == id).first()
    if not field:
        raise HTTPException(status_code=404, detail="Field not found")

    existing = (
        db.query(FieldOption)
        .filter(
            FieldOption.field_id == id,
            FieldOption.option_value == option_in.option_value,
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=400,
            detail=f"Option value '{option_in.option_value}' already exists for this field",
        )

    option = FieldOption(field_id=id, **option_in.model_dump())
    db.add(option)
    db.commit()
    db.refresh(option)
    return option


@router.patch(
    "/api/admin/field-options/{id}",
    response_model=FieldOptionOut,
    summary="Update a field option (admin)",
)
def update_option(
    id: int,
    option_in: FieldOptionUpdate,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
):
    """
    Update a field option's label, sort_order, or disable it (enabled=false).
    Only provided fields are updated (partial update).
    """
    option = db.query(FieldOption).filter(FieldOption.id == id).first()
    if not option:
        raise HTTPException(status_code=404, detail="Option not found")

    update_data = option_in.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(option, key, value)

    db.commit()
    db.refresh(option)
    return option
