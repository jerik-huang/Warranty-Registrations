"""E2E: confirm public warranty submission now writes an audit log (warranty.submit)."""
import time

from app.database import SessionLocal
from app.models import FormField, AuditLog, WarrantyRegistration
from app.main import app
from fastapi.testclient import TestClient


def main():
    db = SessionLocal()
    fields = db.query(FormField).filter(FormField.enabled == True).order_by(FormField.sort_order).all()
    sn = f"E2E_AUDIT_{int(time.time())}"
    answers = {}
    for f in fields:
        k = f.field_key
        if k == "sn_code":
            answers[k] = sn
        elif f.field_type == "email":
            answers[k] = "e2e_test@example.com"
        elif f.field_type == "phone":
            answers[k] = "13800138000"
        elif f.field_type == "single_select":
            opt = next((o.option_value for o in f.options if o.enabled), None)
            answers[k] = opt if opt is not None else "x"
        elif f.field_type == "multi_select":
            opts = [o.option_value for o in f.options if o.enabled]
            answers[k] = opts[:1] if opts else ["x"]
        else:
            answers[k] = "e2e_test_value"
    db.close()

    client = TestClient(app)
    r = client.post("/api/warranty-registrations", json={"answers": answers})
    print("SUBMIT status:", r.status_code)
    if r.status_code >= 400:
        print("  body:", r.text[:400])
        return

    data = r.json()
    reg_id = data.get("id")
    print("  created registration id:", reg_id, "for sn:", sn)

    db = SessionLocal()
    aud = (
        db.query(AuditLog)
        .filter(AuditLog.action == "warranty.submit", AuditLog.target_id == str(reg_id))
        .order_by(AuditLog.id.desc())
        .first()
    )
    if aud:
        print("AUDIT ROW CREATED -> id=%s actor_type=%s actor_name=%s summary=%r detail=%s"
              % (aud.id, aud.actor_type, aud.actor_name, aud.summary, aud.detail_json))
    else:
        print("AUDIT ROW MISSING for registration", reg_id)

    # cleanup the test registration + its audit row
    if reg_id:
        reg = db.query(WarrantyRegistration).filter(WarrantyRegistration.id == reg_id).first()
        if reg:
            db.delete(reg)
        if aud:
            db.delete(aud)
        db.commit()
        print("cleaned up test rows")
    db.close()


if __name__ == "__main__":
    main()
