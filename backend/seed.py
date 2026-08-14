"""
Database seed script.

Creates all tables (if they do not exist) and inserts:
  - Default admin user:  admin / <SEED_ADMIN_PASSWORD or random in prod>
  - 6 default form fields: Name, Email, Phone, Platform, Product, SN Code
  - Platform options: Amazon, eBay
  - Product options:  001 (12V 8Ah), 002 (12V 10Ah)

The default admin password is resolved by _resolve_seed_admin_password():
set SEED_ADMIN_PASSWORD (recommended for prod), or it falls back to 'admin123'
in development, or a one-time random password in production.

Usage:
    cd backend
    python seed.py
"""

import sys
import os
import secrets

# Ensure the backend directory is on the Python path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from sqlalchemy import inspect, text

from app.database import Base, engine, SessionLocal
from app.models import (
    AdminUser,
    FormField,
    FieldOption,
    Role,
    RolePermission,
    User,
    UserToken,
)
from app.auth import hash_password
from app.rbac import ROLE_PERMISSIONS


def _ensure_role_id_column():
    """Add admin_users.role_id if it is missing (create_all won't ALTER existing tables)."""
    inspector = inspect(engine)
    existing = {c["name"] for c in inspector.get_columns("admin_users")}
    if "role_id" not in existing:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "ALTER TABLE admin_users ADD COLUMN role_id INT NULL, "
                    "ADD CONSTRAINT fk_admin_role FOREIGN KEY (role_id) "
                    "REFERENCES roles(id) ON DELETE SET NULL"
                )
            )
        print("[+] Added role_id column to admin_users")


def _ensure_user_id_column():
    """Add warranty_registrations.user_id if it is missing (create_all won't ALTER existing tables)."""
    inspector = inspect(engine)
    existing = {c["name"] for c in inspector.get_columns("warranty_registrations")}
    if "user_id" not in existing:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "ALTER TABLE warranty_registrations ADD COLUMN user_id INT NULL, "
                    "ADD CONSTRAINT fk_warranty_user FOREIGN KEY (user_id) "
                    "REFERENCES users(id) ON DELETE SET NULL"
                )
            )
        print("[+] Added user_id column to warranty_registrations")


def _resolve_seed_admin_password() -> str:
    """Resolve the password used for the seeded default admin account.

    Security (S3): the historical hardcoded ``admin123`` default is removed.
    Resolution order:
      1. SEED_ADMIN_PASSWORD env var (works for both dev and prod).
      2. ENVIRONMENT == 'development' -> fall back to 'admin123' WITH a warning,
         so local workflows keep working without extra setup.
      3. Otherwise (production by default) -> generate a strong random password,
         print it ONCE, and use it. The operator MUST capture it immediately
         because it is never shown again.
    """
    env_pw = os.getenv("SEED_ADMIN_PASSWORD")
    if env_pw:
        print("[seed] Using admin password from SEED_ADMIN_PASSWORD env var.")
        return env_pw

    if os.getenv("ENVIRONMENT", "production").lower() == "development":
        print(
            "[seed][WARNING] Using insecure dev default password 'admin123'. "
            "DO NOT use this in production - set SEED_ADMIN_PASSWORD instead."
        )
        return "admin123"

    pw = secrets.token_urlsafe(16)
    print(
        "[seed] Generated a RANDOM admin password (shown once - save it now):"
    )
    print(f"[seed]     username: admin")
    print(f"[seed]     password: {pw}")
    return pw


def seed():
    """Run the seed process."""
    # Create all tables
    Base.metadata.create_all(bind=engine)
    _ensure_role_id_column()
    _ensure_user_id_column()

    db = SessionLocal()
    try:
        # ------------------------------------------------------------------
        # 1. Default admin user
        # ------------------------------------------------------------------
        admin = db.query(AdminUser).filter(AdminUser.username == "admin").first()
        if not admin:
            admin = AdminUser(
                username="admin",
                password_hash=hash_password(_resolve_seed_admin_password()),
                enabled=True,
            )
            db.add(admin)
            print("[+] Created default admin user: admin")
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

        # ------------------------------------------------------------------
        # 3. Roles & permissions (RBAC)
        # ------------------------------------------------------------------
        for code, perms in ROLE_PERMISSIONS.items():
            role = db.query(Role).filter(Role.code == code).first()
            if not role:
                role = Role(
                    code=code,
                    name=code.replace("_", " ").title(),
                    description="System role",
                    is_system=True,
                )
                db.add(role)
                db.flush()
                print(f"[+] Created role: {code}")
            existing = {
                p.permission_code
                for p in db.query(RolePermission)
                .filter(RolePermission.role_id == role.id)
                .all()
            }
            for pc in perms:
                if pc not in existing:
                    db.add(RolePermission(role_id=role.id, permission_code=pc))
            print(f"    role '{code}' permissions: {sorted(perms)}")

        # Assign the existing default admin to super_admin (idempotent).
        super_admin = db.query(Role).filter(Role.code == "super_admin").first()
        admin = db.query(AdminUser).filter(AdminUser.username == "admin").first()
        if admin and super_admin and admin.role_id != super_admin.id:
            admin.role_id = super_admin.id
            print("[+] Assigned default admin -> super_admin")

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
