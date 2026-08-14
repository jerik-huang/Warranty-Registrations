"""
U1 end-to-end verification for the regular-user account system.
Covers: register, login, /me, submit-with-link, my-warranties, forgot/reset,
email-verify, admin<->user isolation, and anonymous submission.
Run: python _verify_u1.py
"""
import json
import time
import urllib.request
import urllib.error

BASE = "http://127.0.0.1:8000"
TS = int(time.time())
EMAIL = f"u1test_{TS}@example.com"
PASSWORD = "Passw0rd123"
NEW_PASSWORD = "NewPassw0rd99"
STAMP = str(TS)


def req(method, path, body=None, token=None, form=False):
    url = BASE + path
    data = None
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if body is not None:
        if form:
            data = urllib.parse.urlencode(body).encode()
            headers["Content-Type"] = "application/x-www-form-urlencoded"
        else:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
    r = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r, timeout=10) as resp:
            return resp.status, resp.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()
    except Exception as e:  # noqa
        return -1, str(e)


results = []


def check(name, cond, extra=""):
    results.append((name, cond))
    print(f"[{'PASS' if cond else 'FAIL'}] {name}" + (f"  -> {extra}" if extra else ""))


# 1) Register
st, body = req("POST", "/api/auth/register", {
    "email": EMAIL, "password": PASSWORD, "display_name": "U1 Tester"})
reg = json.loads(body) if body else {}
check("register 201", st == 201, f"status={st}")
verify_token = reg.get("verify_token")
check("register returns verify_token (站内版)", bool(verify_token), "")

# 2) Login
st, body = req("POST", "/api/auth/login", {"username": EMAIL, "password": PASSWORD}, form=True)
login = json.loads(body) if body else {}
user_token = login.get("access_token")
check("login 200 + user token", st == 200 and bool(user_token), f"status={st} role={login.get('role')}")

# 3) /me
st, body = req("GET", "/api/auth/me", token=user_token)
me = json.loads(body) if body else {}
check("me 200 + email match", st == 200 and me.get("email") == EMAIL, f"status={st}")
check("me is_verified False initially", me.get("is_verified") is False, f"is_verified={me.get('is_verified')}")

# 4) Submit warranty WITH user token (should link user_id)
answers = {
    "name": "U1 Test User", "email": EMAIL, "phone": "1234567890",
    "platform": "Amazon", "product": "001", "sn_code": f"U1SN-{STAMP}",
}
st, body = req("POST", "/api/warranty-registrations", {"answers": answers}, token=user_token)
submit = json.loads(body) if body else {}
check("submit with user token 201", st == 201, f"status={st} id={submit.get('id')}")
warranty_id = submit.get("id")

# 5) my-warranties returns it
st, body = req("GET", "/api/auth/my-warranties", token=user_token)
mw = json.loads(body) if body else {}
ids = [it["id"] for it in mw.get("items", [])]
check("my-warranties 200 + contains new record", st == 200 and warranty_id in ids,
      f"status={st} total={mw.get('total')} has={warranty_id in ids}")

# 6) Forgot password -> reset token
st, body = req("POST", "/api/auth/forgot-password", {"email": EMAIL})
fp = json.loads(body) if body else {}
reset_token = fp.get("reset_token")
check("forgot-password returns reset_token (站内版)", st == 200 and bool(reset_token), f"status={st}")

# 7) Reset password
st, body = req("POST", "/api/auth/reset-password", {"token": reset_token, "new_password": NEW_PASSWORD})
check("reset-password 200", st == 200, f"status={st}")

# 8) Login with NEW password
st, body = req("POST", "/api/auth/login", {"username": EMAIL, "password": NEW_PASSWORD}, form=True)
login2 = json.loads(body) if body else {}
user_token2 = login2.get("access_token")
check("login with new password 200", st == 200 and bool(user_token2), f"status={st}")

# 9) Old password no longer works
st, _ = req("POST", "/api/auth/login", {"username": EMAIL, "password": PASSWORD}, form=True)
check("old password rejected 401", st == 401, f"status={st}")

# 10) Verify email with token
st, body = req("POST", "/api/auth/verify-email", {"token": verify_token})
ve = json.loads(body) if body else {}
check("verify-email 200", st == 200, f"status={st} email={ve.get('email')}")
st, body = req("GET", "/api/auth/me", token=user_token2)
me2 = json.loads(body) if body else {}
check("me is_verified True after verify", me2.get("is_verified") is True, f"is_verified={me2.get('is_verified')}")

# 11) Isolation: user token -> admin endpoint rejected (401 or 403)
st, _ = req("GET", "/api/admin/warranties", token=user_token2)
check("user token -> /api/admin/warranties rejected", st in (401, 403), f"status={st}")

# 12) Isolation: admin token -> /api/auth/me 401 (sub is not a user)
st, _ = req("POST", "/api/admin/login", {"username": "admin", "password": "admin123"}, form=True)
admin_login = json.loads(_[-1]) if False else None
# fetch admin token properly
st_a, body_a = req("POST", "/api/admin/login", {"username": "admin", "password": "admin123"}, form=True)
admin_tok = (json.loads(body_a) if body_a else {}).get("access_token")
st, _ = req("GET", "/api/auth/me", token=admin_tok)
check("admin token -> /api/auth/me 401", st == 401, f"status={st}")

# 13) Anonymous submission still works (no token)
anon = {
    "name": "Anon User", "email": "anon@example.com", "phone": "0987654321",
    "platform": "eBay", "product": "002", "sn_code": f"ANON-{STAMP}",
}
st, body = req("POST", "/api/warranty-registrations", {"answers": anon})
check("anonymous submit 201", st == 201, f"status={st}")

# 14) Duplicate email register -> 409
st, _ = req("POST", "/api/auth/register", {"email": EMAIL, "password": PASSWORD, "display_name": "x"})
check("duplicate email register 409", st == 409, f"status={st}")

# 15) Weak password register -> 422
st, _ = req("POST", "/api/auth/register", {"email": f"weak_{TS}@example.com", "password": "weak"})
check("weak password register 422", st == 422, f"status={st}")

passed = sum(1 for _, c in results if c)
total = len(results)
print(f"\n=== U1 verification: {passed}/{total} passed ===")
exit(0 if passed == total else 1)
