"""Verify user self-service edit/delete: ownership, 401/403/404, update preserves originals, delete."""
import json
import time
import urllib.request
import urllib.error

BASE = "http://127.0.0.1:8000"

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
        resp = urllib.request.urlopen(r, timeout=10)
        return resp.status, resp.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

import urllib.parse

def register(email, pw="Test1234"):
    s, b = req("POST", "/api/auth/register", {"email": email, "password": pw, "display_name": email.split("@")[0]})
    return s, b

def login(email, pw="Test1234"):
    s, b = req("POST", "/api/auth/login", {"username": email, "password": pw}, form=True)
    if s == 200:
        return json.loads(b)["access_token"]
    raise RuntimeError(f"login failed {s} {b}")

def submit(token, answers):
    s, b = req("POST", "/api/warranty-registrations", {"answers": answers}, token=token)
    return s, b

def get_detail(token, wid):
    return req("GET", f"/api/auth/my-warranties/{wid}", token=token)

def put_detail(token, wid, answers):
    return req("PUT", f"/api/auth/my-warranties/{wid}", {"answers": answers}, token=token)

def delete_detail(token, wid):
    return req("DELETE", f"/api/auth/my-warranties/{wid}", token=token)

ts = str(int(time.time()))
a_email = f"selfedit_a_{ts}@example.com"
b_email = f"selfedit_b_{ts}@example.com"

results = []
def check(name, cond, extra=""):
    results.append((name, cond, extra))
    print(("PASS" if cond else "FAIL"), name, extra)

# 1. register two users
sa, _ = register(a_email)
sb, _ = register(b_email)
check("register A 201", sa == 201, f"status={sa}")
check("register B 201", sb == 201, f"status={sb}")

tokenA = login(a_email)
tokenB = login(b_email)
check("login A ok", bool(tokenA))
check("login B ok", bool(tokenB))

# 2. submit a warranty as A
orig = {
    "name": "Alice Original",
    "email": a_email,
    "phone": "12345678",
    "platform": "Amazon",
    "product": "12V 8Ah",
    "sn_code": f"SN-{ts}",
}
s, b = submit(tokenA, orig)
check("submit A 201", s == 201, f"status={s}")
wid = json.loads(b)["id"]

# 3. GET detail as A -> original values
s, b = get_detail(tokenA, wid)
check("GET detail 200", s == 200, f"status={s}")
det = json.loads(b)
check("GET name matches", det.get("name") == orig["name"], det.get("name"))
check("GET platform matches", det.get("platform") == orig["platform"], det.get("platform"))

# 4. PUT: change only phone, send others as original (simulate frontend)
new_answers = dict(orig)
new_answers["phone"] = "99999999"
s, b = put_detail(tokenA, wid, new_answers)
check("PUT 200", s == 200, f"status={s} {b[:120]}")
det2 = json.loads(b)
check("phone updated", det2.get("phone") == "99999999", det2.get("phone"))
check("name preserved", det2.get("name") == orig["name"], det2.get("name"))
check("platform preserved", det2.get("platform") == orig["platform"], det2.get("platform"))
check("sn preserved", det2.get("sn_code") == orig["sn_code"], det2.get("sn_code"))

# 5. ownership: B tries GET/PUT/DELETE on A's record -> 403
s, _ = get_detail(tokenB, wid)
check("B GET 403", s == 403, f"status={s}")
s, _ = put_detail(tokenB, wid, new_answers)
check("B PUT 403", s == 403, f"status={s}")
s, _ = delete_detail(tokenB, wid)
check("B DELETE 403", s == 403, f"status={s}")

# 6. anonymous -> 401
s, _ = get_detail(None, wid)
check("anon GET 401", s == 401, f"status={s}")

# 7. 404 for non-existent id
s, _ = get_detail(tokenA, 99999999)
check("GET missing 404", s == 404, f"status={s}")

# 8. delete as A -> 200, then 404
s, _ = delete_detail(tokenA, wid)
check("DELETE 200", s == 200, f"status={s}")
s, _ = get_detail(tokenA, wid)
check("GET after delete 404", s == 404, f"status={s}")

print("\n=== SUMMARY ===")
passed = sum(1 for _, c, _ in results if c)
print(f"{passed}/{len(results)} passed")
if passed != len(results):
    print("SOME CHECKS FAILED")
else:
    print("ALL PASS")
