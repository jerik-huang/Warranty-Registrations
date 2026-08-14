import json, sys, time, urllib.request, urllib.error, urllib.parse
sys.path.insert(0, ".")
BASE = "http://127.0.0.1:8030"

def post(path, body, token=None, form=False):
    data = urllib.parse.urlencode(body).encode() if form else json.dumps(body).encode()
    headers = {"Content-Type": "application/x-www-form-urlencoded" if form else "application/json"}
    if token: headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(BASE + path, data=data, headers=headers, method="POST")
    try:
        r = urllib.request.urlopen(req); return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read().decode())
        except Exception: return e.code, {}

def get(path, token=None):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    req = urllib.request.Request(BASE + path, headers=headers)
    try:
        r = urllib.request.urlopen(req)
        try: return r.status, json.loads(r.read().decode())
        except Exception: return r.status, {}
    except urllib.error.HTTPError as e:
        return e.code, {}

ok = True
def check(name, cond):
    global ok
    print(("PASS" if cond else "FAIL"), name)
    if not cond: ok = False

# health
s,_ = get("/api/health"); check("health 200", s == 200)
# frontend served
s,_ = get("/"); check("frontend index 200", s == 200)

# user register + login
email = f"final_{int(time.time())}@example.com"
s,_ = post("/api/auth/register", {"email": email, "password": "Password123", "display_name": "f"})
check("register 201", s == 201)
s, login = post("/api/auth/login", {"username": email, "password": "Password123"}, form=True)
check("user login 200", s == 200); utok = login.get("access_token")
s,_ = get("/api/auth/me", utok); check("user me 200", s == 200)

# P0-1: forgot-password no token leak
s, fp = post("/api/auth/forgot-password", {"email": email})
check("forgot no reset_token key", "reset_token" not in fp)
s2, fp2 = post("/api/auth/forgot-password", {"email": "nope@nope.com"})
check("forgot identical message", fp.get("message") == fp2.get("message"))

# P0-2: admin create pending stores hash, not plaintext
s, alogin = post("/api/admin/login", {"username": "admin", "password": "admin123"}, form=True)
check("admin login 200", s == 200); atok = alogin["access_token"]
pw = "AdminPw!xyz123"
s, created = post("/api/admin/admins", {"username": f"fin_{int(time.time())}", "password": pw, "role_code": "viewer", "enabled": True}, token=atok)
check("create-admin pending 202", s == 202)
from app.database import SessionLocal
from app.models import ApprovalRequest
db = SessionLocal()
try:
    req = db.query(ApprovalRequest).order_by(ApprovalRequest.id.desc()).first()
    pl = req.payload or {}
    check("payload has password_hash", "password_hash" in pl)
    check("payload no plaintext password", "password" not in pl)
    check("plaintext not in payload json", pw not in json.dumps(pl))
finally:
    db.close()

# P0-3: rate limit on admin login
codes = []
for _ in range(13):
    codes.append(post("/api/admin/login", {"username":"admin","password":"x"}, form=True)[0])
check("rate limit 429 triggered", 429 in codes)

# P0-4: logout revokes
s,_ = post("/api/auth/logout", {}, token=utok); check("user logout 200", s == 200)
s,_ = get("/api/auth/me", utok); check("token revoked after logout 401", s == 401)

print("FINAL SMOKE:", "PASS" if ok else "FAIL")
