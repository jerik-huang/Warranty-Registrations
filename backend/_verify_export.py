import json
import urllib.request
import urllib.parse
import base64
import io
import csv

BASE = "http://127.0.0.1:8000"

def req(method, path, token=None, params=None, raw=False):
    url = BASE + path
    if params:
        url += "?" + urllib.parse.urlencode(params)
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    r = urllib.request.Request(url, method=method, headers=headers)
    try:
        resp = urllib.request.urlopen(r)
        body = resp.read()
        return resp.status, (body if raw else body.decode("utf-8", "replace"))
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")

def login(username, password):
    data = urllib.parse.urlencode({"username": username, "password": password}).encode()
    r = urllib.request.Request(BASE + "/api/admin/login", data=data,
                               headers={"Content-Type": "application/x-www-form-urlencoded"})
    resp = urllib.request.urlopen(r)
    return json.loads(resp.read())["access_token"]

passed = failed = 0
def check(label, cond, extra=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"  [PASS] {label}")
    else:
        failed += 1
        print(f"  [FAIL] {label}  {extra}")

print("=== Login as super_admin ===")
token = login("admin", "admin123")
check("super_admin login", bool(token))

print("=== Current record count ===")
st, body = req("GET", "/api/admin/warranties", token, {"page_size": 1})
total = json.loads(body)["total"]
print(f"  total records = {total}")
check("list reachable", st == 200)

print("=== Export CSV (all) ===")
st, data = req("GET", "/api/admin/warranties/export", token,
               {"format": "csv"}, raw=True)
check("csv status 200", st == 200, f"got {st}")
check("csv is bytes", isinstance(data, bytes) and len(data) > 0)
text = data.decode("utf-8-sig", "replace")
check("csv has header 提交时间", "提交时间" in text)
check("csv has SN Code header", "SN Code" in text)
rows = list(csv.reader(io.StringIO(text)))
check("csv header row count matches col count", len(rows) >= 1 and len(rows[0]) >= 7,
      f"header={rows[0] if rows else None}")
if rows:
    print(f"  csv rows (incl header): {len(rows)}")

print("=== Export XLSX (all) ===")
st, data = req("GET", "/api/admin/warranties/export", token,
               {"format": "xlsx"}, raw=True)
check("xlsx status 200", st == 200, f"got {st}")
check("xlsx magic bytes", data[:2] == b"PK")
check("xlsx non-empty", len(data) > 0)
# parse xlsx
try:
    from openpyxl import load_workbook
    wb = load_workbook(io.BytesIO(data))
    ws = wb.active
    xrows = list(ws.iter_rows(values_only=True))
    check("xlsx header 提交时间", xrows and "提交时间" in (xrows[0] or []), f"hdr={xrows[0] if xrows else None}")
    check("xlsx row count == csv data rows", len(xrows) == len(rows),
          f"xlsx={len(xrows)} csv={len(rows)}")
except Exception as e:
    failed += 1
    print(f"  [FAIL] xlsx parse: {e}")

print("=== Export with keyword filter ===")
if total > 0:
    st, body = req("GET", "/api/admin/warranties", token, {"page_size": 1})
    sample = json.loads(body)["items"][0]
    kw = (sample.get("name") or sample.get("email") or sample.get("sn_code") or "").split()[0] if (sample.get("name") or sample.get("email") or sample.get("sn_code")) else ""
    if kw:
        st2, data2 = req("GET", "/api/admin/warranties/export", token,
                         {"format": "csv", "keyword": kw}, raw=True)
        rows2 = list(csv.reader(io.StringIO(data2.decode("utf-8-sig", "replace"))))
        check("filtered export returned <= unfiltered", len(rows2) <= len(rows),
              f"filtered={len(rows2)} all={len(rows)}")
        print(f"  keyword='{kw}' -> filtered csv rows={len(rows2)}")
    else:
        print("  (no keyword available to test filter)")
else:
    print("  (no records to test filter)")

print("=== viewer cannot export (403) ===")
# create temp viewer
import subprocess
sub = subprocess.run(
    ["venv/Scripts/python.exe", "-c",
     "import bcrypt; from app.database import SessionLocal; from app.models import AdminUser, Role; "
     "db=SessionLocal(); vr=db.query(Role).filter(Role.code=='viewer').first(); "
     "db.query(AdminUser).filter(AdminUser.username=='viewer_export_test').delete(); db.commit(); "
     "db.add(AdminUser(username='viewer_export_test', password_hash=bcrypt.hashpw(b'v1234567', bcrypt.gensalt()).decode(), enabled=True, role_id=vr.id)); "
     "db.commit(); db.close(); print('viewer_export_test created')"],
    cwd="C:/Users/jerik/Desktop/warranty_registration/backend",
    capture_output=True, text=True)
print("  ", sub.stdout.strip(), sub.stderr.strip()[:120])
vtoken = login("viewer_export_test", "v1234567")
st, _ = req("GET", "/api/admin/warranties/export", vtoken, {"format": "csv"}, raw=True)
check("viewer export -> 403", st == 403, f"got {st}")

print("=== Audit log records warranty.export ===")
st, body = req("GET", "/api/admin/audit-logs", token,
               {"action": "warranty.export", "page_size": 5})
items = json.loads(body)["items"]
check("audit has warranty.export entries", len(items) >= 1,
      f"count={len(items)}")
if items:
    print(f"  latest export audit: action={items[0]['action']} summary={items[0]['summary']}")

print(f"\n==== RESULT: {passed} passed, {failed} failed ====")
