"""E2E for superadmin self password change on the freshly restarted instance."""
import json
import urllib.request

BASE = "http://127.0.0.1:8000"


def req(method, path, token=None, body=None):
    url = BASE + path
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    if data is not None:
        r.add_header("Content-Type", "application/json")
    if token:
        r.add_header("Authorization", "Bearer " + token)
    try:
        resp = urllib.request.urlopen(r, timeout=10)
        return resp.status, json.loads(resp.read().decode() or "null")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode() or "null")


def login(username, password):
    r = urllib.request.Request(
        BASE + "/api/admin/login",
        data=urllib.parse.urlencode({"username": username, "password": password}).encode(),
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    resp = urllib.request.urlopen(r, timeout=10)
    return json.loads(resp.read().decode())["access_token"]


import urllib.parse

ok = True
# 1) login as superadmin (admin/admin123)
tok = login("admin", "admin123")
print("login superadmin -> token len", len(tok))
# 2) wrong current password -> 401
s, b = req("PUT", "/api/admin/me/password", tok, {"current_password": "wrong", "new_password": "NewPass123"})
print("wrong current pw ->", s, "(expect 401)")
ok &= s == 401
# 3) correct change -> 200
s, b = req("PUT", "/api/admin/me/password", tok, {"current_password": "admin123", "new_password": "NewPass123"})
print("correct change ->", s, b, "(expect 200)")
ok &= s == 200
# 4) login with NEW password -> 200
try:
    tok2 = login("admin", "NewPass123")
    print("login with NEW password -> OK (token len %d)" % len(tok2))
except Exception as e:
    print("login with NEW password FAILED:", e)
    ok = False
# 5) change back to admin123 (so dev env stays usable)
s, b = req("PUT", "/api/admin/me/password", tok2, {"current_password": "NewPass123", "new_password": "admin123"})
print("change back to admin123 ->", s, b, "(expect 200)")
ok &= s == 200
# 6) audit records present
s, b = req("GET", "/api/admin/audit-logs?action=admin.password.change&page_size=5", tok2)
total = b.get("total", 0) if isinstance(b, dict) else 0
print("audit admin.password.change total ->", total, "(expect >=2)")
ok &= total >= 2

print("\nRESULT:", "ALL PASS" if ok else "FAIL")
