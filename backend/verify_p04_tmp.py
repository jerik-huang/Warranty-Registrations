import json, sys, time, urllib.request, urllib.error, urllib.parse
sys.path.insert(0, ".")
from app.database import SessionLocal
from app.models import UserToken

BASE = "http://127.0.0.1:8024"


def post(path, body, token=None, form=False):
    data = urllib.parse.urlencode(body).encode() if form else json.dumps(body).encode()
    headers = {"Content-Type": "application/x-www-form-urlencoded" if form else "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(BASE + path, data=data, headers=headers, method="POST")
    try:
        r = urllib.request.urlopen(req)
        return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode())
        except Exception:
            return e.code, {}


def get(path, token):
    req = urllib.request.Request(BASE + path, headers={"Authorization": f"Bearer {token}"})
    try:
        r = urllib.request.urlopen(req)
        return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, {}


ok = True

# --- User flow ---
email = f"p04_{int(time.time())}@example.com"
s, reg = post("/api/auth/register", {"email": email, "password": "Password123", "display_name": "p04"})
print("register:", s)
s, login = post("/api/auth/login", {"username": email, "password": "Password123"}, form=True)
assert s == 200, login
tokenA = login["access_token"]
print("login tokenA len:", len(tokenA))

s, me = get("/api/auth/me", tokenA)
print("me with tokenA (expect 200):", s)
if s != 200:
    print("FAIL: tokenA not accepted right after login"); ok = False

# logout -> revoke
s, lo = post("/api/auth/logout", {}, token=tokenA)
print("logout tokenA (expect 200):", s)
if s != 200:
    print("FAIL: logout failed"); ok = False

s, me2 = get("/api/auth/me", tokenA)
print("me with tokenA AFTER logout (expect 401):", s)
if s != 401:
    print("FAIL: revoked token still works"); ok = False

# new login -> tokenB
s, loginB = post("/api/auth/login", {"username": email, "password": "Password123"}, form=True)
tokenB = loginB["access_token"]
s, meB = get("/api/auth/me", tokenB)
print("me with tokenB (expect 200):", s)
if s != 200:
    print("FAIL: tokenB not accepted"); ok = False

# reset password -> should bump version and invalidate tokenB
post("/api/auth/forgot-password", {"email": email})  # generates token server-side
db = SessionLocal()
try:
    ut = db.query(UserToken).filter(UserToken.token_type == "reset_password").order_by(UserToken.id.desc()).first()
    reset_token = ut.token
finally:
    db.close()
s, rp = post("/api/auth/reset-password", {"token": reset_token, "new_password": "NewPassword456"})
print("reset-password (expect 200):", s)
if s != 200:
    print("FAIL: reset failed", rp); ok = False

s, meB2 = get("/api/auth/me", tokenB)
print("me with tokenB AFTER reset (expect 401):", s)
if s != 401:
    print("FAIL: old token survived password reset"); ok = False

# login with NEW password works
s, loginC = post("/api/auth/login", {"username": email, "password": "NewPassword456"}, form=True)
print("login with new password (expect 200):", s)
if s != 200:
    print("FAIL: cannot login after reset"); ok = False
else:
    tokenC = loginC["access_token"]
    s, meC = get("/api/auth/me", tokenC)
    print("me with tokenC (expect 200):", s)
    if s != 200:
        print("FAIL: tokenC rejected"); ok = False

# --- Admin flow ---
s, alogin = post("/api/admin/login", {"username": "admin", "password": "admin123"}, form=True)
assert s == 200, alogin
adminTok = alogin["access_token"]
s, adme = get("/api/admin/roles", adminTok)
print("admin roles with token (expect 200):", s)
s, adlo = post("/api/admin/logout", {}, token=adminTok)
print("admin logout (expect 200):", s)
s, adme2 = get("/api/admin/roles", adminTok)
print("admin roles AFTER logout (expect 401):", s)
if s != 401:
    print("FAIL: admin token survived logout"); ok = False

print("P0-4 RESULT:", "PASS" if ok else "FAIL")
