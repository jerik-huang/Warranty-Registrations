"""
Database seed script.

Creates all tables (if they do not exist) and inserts:
  - Default admin user:  admin / admin123
  - 6 default form fields: Name, Email, Phone, Platform, Product, SN Code
  - Platform options: Amazon, eBay
  - Product options:  001 (12V 8Ah), 002 (12V 10Ah)

Usage:
    cd backend
    python seed.py
"""

import sys
import os

# Ensure the backend directory is on the Python path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app.database import Base, engine, SessionLocal
from app.models import AdminUser, FormField, FieldOption
from app.auth import hash_password


def seed():
    """Run the seed process."""
    # Create all tables
    Base.metadata.create_all(bind=engine)

    db = SessionLocal()
    try:
        # ------------------------------------------------------------------
        # 1. Default admin user
        # ------------------------------------------------------------------
        admin = db.query(AdminUser).filter(AdminUser.username == "admin").first()
        if not admin:
            admin = AdminUser(
                username="admin",
                password_hash=hash_password("admin123"),
                enabled=True,
            )
            db.add(admin)
            print("[+] Created default admin user: admin / admin123")
        else:
            print("[=] Admin user already exists, skipping")

        # ------------------------------------------------------------------
        # 2. Default form fields and options
        # ------------------------------------------------------------------
        fields_config = [
            {
                "field_key": "name",
                "label": "Name",
                "field_type": "text",
                "required": True,
                "sort_order": 1,
                "placeholder": "Enter your name",
                "help_text": None,
            },
            {
                "field_key": "email",
                "label": "Email",
                "field_type": "email",
                "required": True,
                "sort_order": 2,
                "placeholder": "Enter your email",
                "help_text": None,
            },
            {
                "field_key": "phone",
                "label": "Phone",
                "field_type": "phone",
                "required": True,
                "sort_order": 3,
                "placeholder": "Enter your phone number",
                "help_text": None,
            },
            {
                "field_key": "platform",
                "label": "Select your platform",
                "field_type": "single_select",
                "required": True,
                "sort_order": 4,
                "placeholder": None,
                "help_text": None,
            },
            {
                "field_key": "product",
                "label": "Select your product",
                "field_type": "single_select",
                "required": True,
                "sort_order": 5,
                "placeholder": None,
                "help_text": None,
            },
            {
                "field_key": "sn_code",
                "label": "SN Code",
                "field_type": "text",
                "required": True,
                "sort_order": 6,
                "placeholder": "Enter SN Code",
                "help_text": "Enter the serial number found on your product",
            },
        ]

        # Options configuration keyed by field_key
        options_config = {
            "platform": [
                {"option_value": "Amazon", "option_label": "Amazon", "sort_order": 1},
                {"option_value": "eBay", "option_label": "eBay", "sort_order": 2},
            ],
            "product": [
                {"option_value": "001", "option_label": "12V 8Ah", "sort_order": 1},
                {"option_value": "002", "option_label": "12V 10Ah", "sort_order": 2},
            ],
        }

        for fc in fields_config:
            field = (
                db.query(FormField)
                .filter(FormField.field_key == fc["field_key"])
                .first()
            )
            if not field:
                field = FormField(**fc)
                db.add(field)
                db.flush()  # get the id
                print(f"[+] Created field: {fc['field_key']} ({fc['label']})")

                # Add options if configured
                opts = options_config.get(fc["field_key"], [])
                for opt in opts:
                    db.add(FieldOption(field_id=field.id, **opt))
                    print(
                        f"    -> option: {opt['option_value']} = {opt['option_label']}"
                    )
            else:
                print(f"[=] Field '{fc['field_key']}' already exists, skipping")

        db.commit()
        print("\n[OK] Seed completed successfully!")

    except Exception as e:
        db.rollback()
        print(f"\n[ERROR] Seed failed: {e}")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed()
