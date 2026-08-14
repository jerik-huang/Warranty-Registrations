"""Verify that all project timestamps now match the system local clock (GMT+8)."""
import datetime as dt
import json
import urllib.request
import urllib.error

from app.database import SessionLocal
from app.models import WarrantyRegistration

BASE = "http://127.0.0.1:8000"
passed = failed = 0


def check(label, cond, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"  [PASS] {label}  {detail}")
    else:
        failed += 1
        print(f"  [FAIL] {label}  {detail}")


print("=== system local now:", dt.datetime.now(), " utcnow:", dt.datetime.utcnow(), "===")

# 1) ORM insert -> created_at must equal LOCAL now (not UTC)
db = SessionLocal()
try:
    rec = WarrantyRegistration(name="__time_test__", email="t@t.com")
    db.add(rec)
    db.commit()
    db.refresh(rec)
    stored = rec.created_at
    diff_local = abs((stored - dt.datetime.now()).total_seconds())
    diff_utc = abs((stored - dt.datetime.utcnow()).total_seconds())
    print(f"  inserted created_at = {stored}")
    check("new record created_at == system local time (within 5s)",
          diff_local < 5, f"|Δlocal={diff_local:.1f}s Δutc={diff_utc:.1f}s")
    check("new record is NOT 8h behind (UTC bug fixed)",
          diff_utc > 7 * 3600, f"|Δutc={diff_utc/3600:.1f}h")
finally:
    db.query(WarrantyRegistration).filter(
        WarrantyRegistration.name == "__time_test__").delete()
    db.commit()
    db.close()

# 2) HTTP login -> audit log created_at == local now
def post(path, data=None, headers=None):
    req = urllib.request.Request(BASE + path, data=data, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

# login uses form-encoded OAuth2
import urllib.parse
body = urllib.parse.urlencode({"username": "admin", "password": "admin123"}).encode()
status, body_txt = post("/api/admin/login",
                        data=body,
                        headers={"Content-Type": "application/x-www-form-urlencoded"})
check("admin login 200", status == 200, f"|status={status}")
token = json.loads(body_txt).get("access_token") if status == 200 else None

if token:
    # fetch latest audit logs, find the most recent login entry
    status2, body2 = post("/api/admin/audit-logs?page=1&page_size=10",
                          headers={"Authorization": f"Bearer {token}"})
    logs = json.loads(body2).get("items", []) if status2 == 200 else []
    login_logs = [l for l in logs if l.get("action") == "admin.login"]
    if login_logs:
        latest = max(login_logs, key=lambda x: x["created_at"])
        ct = dt.datetime.fromisoformat(latest["created_at"])
        d = abs((ct - dt.datetime.now()).total_seconds())
        check("audit log created_at == system local time (within 60s)",
              d < 60, f"|created_at={latest['created_at']} Δ={d:.1f}s")
    else:
        check("audit log captured admin.login", False, "|none found")

    # 3) export filename timestamp == local now
    status3, _ = post("/api/admin/warranties/export?format=csv",
                     headers={"Authorization": f"Bearer {token}"})
    # need headers; redo with info
    req = urllib.request.Request(
        BASE + "/api/admin/warranties/export?format=csv",
        headers={"Authorization": f"Bearer {token}"})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            cd = r.headers.get("Content-Disposition", "")
    except Exception as e:
        cd = f"(err {e})"
    import re
    m = re.search(r"warranty_export_(\d{8}_\d{6})\.csv", cd)
    if m:
        stamp = dt.datetime.strptime(m.group(1), "%Y%m%d_%H%M%S")
        d2 = abs((stamp - dt.datetime.now()).total_seconds())
        check("export filename timestamp == system local time (within 60s)",
              d2 < 60, f"|filename_stamp={m.group(1)} Δ={d2:.1f}s")
    else:
        check("export filename timestamp present", False, f"|CD={cd}")

print(f"\nRESULT: passed={passed} failed={failed}")
