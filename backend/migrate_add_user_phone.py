"""
One-time migration: add `phone` column to the `users` table.

The project uses `Base.metadata.create_all` which only creates tables that do
not yet exist — it does NOT add new columns to existing tables. Since we added
`User.phone` to the ORM model, this script applies the corresponding column to
the live database.

Run with the project venv, from the backend/ directory:
    python migrate_add_user_phone.py
"""

from app.database import engine
from sqlalchemy import text


def main():
    with engine.begin() as conn:
        exists = conn.execute(
            text("SHOW COLUMNS FROM users LIKE 'phone'")
        ).fetchone()
        if exists:
            print("Column 'phone' already exists on users. Nothing to do.")
            return
        conn.execute(
            text("ALTER TABLE users ADD COLUMN phone VARCHAR(50) NULL")
        )
        print("Added column 'phone' (VARCHAR(50), nullable) to users.")


if __name__ == "__main__":
    main()
