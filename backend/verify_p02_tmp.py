import json, sys, time, urllib.request, urllib.error
sys.path.insert(0, ".")
from app.database import SessionLocal
from app.models import ApprovalRequest, AuditLog

BASE = "http://127.0.0.1:8022"
PW = "Sup3rSecretPw!xyz" + str(int(time.time()))  # unique plaintext we will assert is never stored


def post(path, body, token=None):
    data = json.dumps(body).encode()
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(BASE + path, data=data, headers=headers, method="POST")
    try:
        r = urllib.request.urlopen(req)
        return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode())


def get(path, token):
    req = urllib.request.Request(BASE + path, headers={"Authorization": f"Bearer {token}"})
    r = urllib.request.urlopen(req)
    return r.status, json.loads(r.read().decode())


ok = True

# 1) super_admin login
s, admin = post("/api/admin/login",
                {"username": "admin", "password": "admin123"},
                )  # form-encoded expected; retry as json won't work
# admin login is form-encoded -> use urllib with urlencode
import urllib.parse
def login_form(username, password):
    data = urllib.parse.urlencode({"username": username, "password": password}).encode()
    req = urllib.request.Request(BASE + "/api/admin/login", data=data,
                                 headers={"Content-Type": "application/x-www-form-urlencoded"},
                                 method="POST")
    r = urllib.request.urlopen(req)
    return r.status, json.loads(r.read().decode())

s, admin = login_form("admin", "admin123")
print("admin login:", s, "role=", admin.get("role"))
assert s == 200 and admin.get("role") == "super_admin", "need super_admin"
token = admin["access_token"]

# 2) submit create-admin pending with a known plaintext password
uname = f"p02viewer_{int(time.time())}"
s, created = post("/api/admin/admins",
                  {"username": uname, "password": PW, "role_code": "viewer", "enabled": True},
                  token=token)
print("create-admin pending:", s, created)
assert s == 202, created
req_id = created["id"]

# 3) DB inspection
db = SessionLocal()
try:
    req = db.query(ApprovalRequest).filter(ApprovalRequest.id == req_id).first()
    payload = req.payload or {}
    print("DB approval_requests.payload keys:", list(payload.keys()))
    if "password" in payload:
        print("FAIL: plaintext 'password' present in approval_requests.payload"); ok = False
    if "password_hash" not in payload:
        print("FAIL: password_hash missing from payload"); ok = False
    if PW in json.dumps(payload):
        print("FAIL: plaintext password found inside payload JSON"); ok = False

    # audit detail for this submit
    aud = db.query(AuditLog).filter(AuditLog.action == f"approval.submit.{req.action_type}").order_by(AuditLog.id.desc()).first()
    detail_raw = aud.detail_json or ""
    print("DB audit detail_json (redacted):", detail_raw[:200])
    if PW in detail_raw:
        print("FAIL: plaintext password in audit detail_json"); ok = False
    if "redacted" not in detail_raw:
        print("WARN: audit detail has no redaction marker (check payload shape)")
finally:
    db.close()

# 4) API list redaction
s, listing = get("/api/admin/approval-requests", token)
print("approval-requests list count:", len(listing))
target = next((x for x in listing if x["id"] == req_id), None)
if target:
    pl = target.get("payload") or {}
    print("API payload keys:", list(pl.keys()))
    if "password" in pl or "password_hash" in pl:
        # both should be redacted (password_hash -> ***redacted***)
        if pl.get("password_hash") != "***redacted***" and "password" in pl:
            print("FAIL: API leaked password fields"); ok = False
        else:
            print("API payload redacted:", pl)
    if PW in json.dumps(target):
        print("FAIL: plaintext password in API response"); ok = False

# 5) approve it and verify the new admin can log in with the password
s, approved = post(f"/api/admin/approval-requests/{req_id}/approve", {"note": "p02 verify"}, token=token)
print("approve:", s)
s, login_new = login_form(uname, PW)
print("new viewer login with original password:", s)
if s != 200:
    print("FAIL: new admin could not log in (hash not applied correctly)"); ok = False

print("P0-2 RESULT:", "PASS" if ok else "FAIL")
