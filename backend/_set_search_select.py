"""One-off data update: switch the `product` and `platform` form fields to the
new `search_select` field type so the frontend renders them as searchable
autocomplete controls.

Run from the backend/ directory:
    python _set_search_select.py
"""
from app.database import SessionLocal
from app.models import FormField

TARGETS = ["product", "platform"]


def main():
    db = SessionLocal()
    try:
        rows = (
            db.query(FormField)
            .filter(FormField.field_key.in_(TARGETS))
            .all()
        )
        if not rows:
            print("No product/platform fields found. Nothing to do.")
            return
        for r in rows:
            old = r.field_type
            r.field_type = "search_select"
            print(f"  {r.field_key}: {old!r} -> 'search_select'")
        db.commit()
        print(f"Updated {len(rows)} field(s) to search_select.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
