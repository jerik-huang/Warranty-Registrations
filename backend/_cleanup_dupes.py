"""Clean up test artifacts created by verify_dupes.cjs (a user + its warranties)."""
import sys
sys.path.insert(0, '.')
from app.database import SessionLocal
from app.models import User, WarrantyRegistration

db = SessionLocal()
try:
    users = db.query(User).filter(User.email.like('dup_verify_%')).all()
    removed_w = 0
    for u in users:
        removed_w += (
            db.query(WarrantyRegistration)
            .filter(WarrantyRegistration.user_id == u.id)
            .delete()
        )
        db.delete(u)
    db.commit()
    print(f'removed users={len(users)} warranties={removed_w}')
finally:
    db.close()
