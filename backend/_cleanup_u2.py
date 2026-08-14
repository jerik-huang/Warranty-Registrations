"""Remove leftover records created by the debug/verification scripts."""
from sqlalchemy import or_

from app.database import SessionLocal
from app.models import WarrantyRegistration

db = SessionLocal()
try:
    stale = (
        db.query(WarrantyRegistration)
        .filter(
            or_(
                WarrantyRegistration.sn_code.like("SN-DBG-%"),
                WarrantyRegistration.sn_code.like("SN-UI-VERIFY-%"),
                WarrantyRegistration.sn_code.like("SN-CRUD-VERIFY%"),
            )
        )
        .all()
    )
    removed = [(w.id, w.sn_code) for w in stale]
    for w in stale:
        db.delete(w)
    db.commit()
    print("removed:", removed or "none")
    print("total warranties now:", db.query(WarrantyRegistration).count())
finally:
    db.close()
