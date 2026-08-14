"""One-off diagnostic for the audit-log system. Not part of the app."""
import sys
from sqlalchemy import inspect, text

from app.database import engine, SessionLocal
from app.models import AuditLog


def main():
    insp = inspect(engine)
    tables = insp.get_table_names()
    print("== audit_logs in tables? ==", "audit_logs" in tables)
    if "audit_logs" not in tables:
        print("TABLE audit_logs DOES NOT EXIST -> create_all never ran or failed.")
        # Try to create it now and report errors
        from app.database import Base
        try:
            Base.metadata.create_all(bind=engine, tables=[AuditLog.__table__])
            print("create_all(audit_logs) OK now:", inspect(engine).get_table_names())
        except Exception as e:
            print("create_all FAILED:", repr(e))
        return

    db = SessionLocal()
    try:
        cnt = db.query(AuditLog).count()
        print("== audit_logs row count ==", cnt)
        rows = (
            db.query(AuditLog)
            .order_by(AuditLog.id.desc())
            .limit(10)
            .all()
        )
        for r in rows:
            print(
                f"  id={r.id} actor_type={r.actor_type} actor_name={r.actor_name} "
                f"action={r.action} target={r.target_type}/{r.target_id} "
                f"summary={r.summary!r} created_at={r.created_at}"
            )
    finally:
        db.close()

    # Probe a direct insert with FULL error (not swallowed)
    print("== probe insert ==")
    db = SessionLocal()
    try:
        log = AuditLog(
            actor_type="system",
            actor_id=None,
            actor_name="diag",
            action="diag.probe",
            target_type=None,
            target_id=None,
            summary="diagnostic probe",
            detail_json=None,
            ip=None,
            user_agent=None,
        )
        db.add(log)
        db.commit()
        print("probe insert OK, new id =", log.id)
        db.delete(log)
        db.commit()
        print("probe delete OK (cleaned up)")
    except Exception as e:
        try:
            db.rollback()
        except Exception:
            pass
        print("probe insert FAILED:", repr(e))
    finally:
        db.close()


if __name__ == "__main__":
    main()
