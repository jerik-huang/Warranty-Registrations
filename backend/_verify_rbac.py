import json
import urllib.parse
import urllib.request

import bcrypt
from app.database import SessionLocal
from app.models import AdminUser, Role

BASE = "http://127.0.0.1:8000"
VIEWER_USER = "viewer_test"
VIEWER_PW = "viewer123"


def req(method, path, token=None, form=None, json_body=None):
    url = BASE + path
    data = None
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if form is not None:
        data = urllib.parse.urlencode(form).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    if json_body is not None:
        data = json.dumps(json_body).encode()
        headers["Content-Type"] = "application/json"
    r = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r) as resp:
            return resp.status, json.loads(resp.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        body = e.read().decode()
        try:
            body = json.loads(body)
        except Exception:
            pass
        return e.code, body


print("=== create a temporary viewer admin in DB ===")
db = SessionLocal()
viewer_role = db.query(Role).filter(Role.code == "viewer").first()
assert viewer_role, "viewer role missing"
existing = db.query(AdminUser).filter(AdminUser.username == VIEWER_USER).first()
if existing:
    db.delete(existing)
    db.commit()
vu = AdminUser(
    username=VIEWER_USER,
    password_hash=bcrypt.hashpw(VIEWER_PW.encode(), bcrypt.gensalt()).decode(),
    enabled=True,
    role_id=viewer_role.id,
)
db.add(vu)
db.commit()
db.close()
print("  created", VIEWER_USER, "with role viewer")

print("=== login as super_admin ===")
st, body = req("POST", "/api/admin/login", form={"username": "admin", "password": "admin123"})
assert st == 200, body
sa_token = body["access_token"]
print("  role =", body["role"], "| #perms =", len(body["permissions"]), "| has form:write =", "form:write" in body["permissions"])
assert body["role"] == "super_admin"
assert "form:write" in body["permissions"]

print("=== login as viewer ===")
st, body = req("POST", "/api/admin/login", form={"username": VIEWER_USER, "password": VIEWER_PW})
assert st == 200, body
v_token = body["access_token"]
print("  role =", body["role"], "| perms =", body["permissions"])
assert body["role"] == "viewer"
assert "form:write" not in body["permissions"]
assert "audit:read" in body["permissions"]

print("=== super_admin: write form field (should 200) ===")
st, body = req("POST", "/api/admin/form-fields", token=sa_token,
               json_body={"field_key": "rbac_tmp", "label": "RBAC Temp", "field_type": "text"})
print("  status =", st)
assert st in (200, 201), body

print("=== super_admin: GET /api/admin/roles (should 200) ===")
st, body = req("GET", "/api/admin/roles", token=sa_token)
print("  status =", st, "| roles =", [r["code"] for r in body])
assert st == 200 and len(body) == 2

print("=== viewer: write form field (should 403) ===")
st, _ = req("POST", "/api/admin/form-fields", token=v_token,
            json_body={"field_key": "rbac_tmp2", "label": "x", "field_type": "text"})
print("  status =", st)
assert st == 403, "viewer must be denied form:write"

print("=== viewer: GET audit-logs (should 200) ===")
st, body = req("GET", "/api/admin/audit-logs?page_size=1", token=v_token)
print("  status =", st)
assert st == 200

print("=== viewer: GET warranties (should 200) ===")
st, _ = req("GET", "/api/admin/warranties?page_size=1", token=v_token)
print("  status =", st)
assert st == 200

print("=== viewer: GET /api/admin/roles (should 403) ===")
st, _ = req("GET", "/api/admin/roles", token=v_token)
print("  status =", st)
assert st == 403, "viewer must be denied role:read"

print("=== cleanup: delete temp viewer + tmp field ===")
db = SessionLocal()
db.query(AdminUser).filter(AdminUser.username == VIEWER_USER).delete()
f = db.query(__import__("app.models", fromlist=["FormField"]).FormField).filter_by(field_key="rbac_tmp").first()
if f:
    db.delete(f)
db.commit()
db.close()
print("  cleaned up")

print("\n[PASS] RBAC verified: super_admin bypasses all; viewer denied write/role-read, allowed read-only.")
