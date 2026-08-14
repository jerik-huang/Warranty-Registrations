import os, sys, json, urllib.request, urllib.parse, urllib.error
sys.path.insert(0, os.path.dirname(__file__))
BASE = "http://127.0.0.1:8077"

def req(method, path, data=None, token=None):
    url = BASE + path
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    body = None
    if data is not None:
        body = json.dumps(data).encode()
        headers["Content-Type"] = "application/json"
    r = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r, timeout=10) as resp:
            return resp.status, resp.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

def login(username, password):
    body = urllib.parse.urlencode({"username": username, "password": password}).encode()
    r = urllib.request.Request(BASE + "/api/admin/login", data=body,
                               headers={"Content-Type": "application/x-www-form-urlencoded"}, method="POST")
    return json.loads(urllib.request.urlopen(r, timeout=10).read()).get("access_token")

print("== login admin (super_admin) ==")
tok = login("admin", "admin123")
print("  token:", "got" if tok else "MISSING")

print("== A: wrong current password -> expect 401 ==")
st, _ = req("PUT", "/api/admin/me/password", {"current_password": "wrong", "new_password": "NewPass123"}, tok)
print("  status:", st, "=>", "OK" if st == 401 else "FAIL")

print("== B: change own password -> expect 200 ==")
st, body = req("PUT", "/api/admin/me/password", {"current_password": "admin123", "new_password": "NewPass123"}, tok)
print("  status:", st, body[:80] if st != 200 else "")
tok2 = login("admin", "NewPass123")
print("  login with NEW password:", "OK" if tok2 else "FAIL")

print("== C: change back to admin123 -> expect 200 ==")
st, body = req("PUT", "/api/admin/me/password", {"current_password": "NewPass123", "new_password": "admin123"}, tok2)
print("  status:", st, body[:80] if st != 200 else "")
tok3 = login("admin", "admin123")
print("  restore login admin123:", "OK" if tok3 else "FAIL")

print("== D: update_admin password-only -> expect 400 (password channel closed) ==")
adm = json.loads(req("GET", "/api/admin/admins", token=tok3)[1])
aid = adm[0]["id"] if adm else None
st, body = req("PUT", f"/api/admin/admins/{aid}", {"new_password": "whatever123"}, tok3)
print("  status:", st, "=>", "OK(400=password ignored)" if st == 400 else f"WARN({st})", body[:80])
