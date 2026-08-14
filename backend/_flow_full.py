import os, sys, json, time, urllib.request, urllib.parse, urllib.error
sys.path.insert(0, os.path.dirname(__file__))
from app.database import SessionLocal
from app.models import AuditLog, WarrantyRegistration

BASE = "http://127.0.0.1:8000"
OK = "✅ OK"; FAIL = "❌ FAIL"

def req(method, path, data=None, token=None, form=False):
    url = BASE + path
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    body = None
    if data is not None:
        if form:
            body = urllib.parse.urlencode(data).encode()
            headers["Content-Type"] = "application/x-www-form-urlencoded"
        else:
            body = json.dumps(data).encode()
            headers["Content-Type"] = "application/json"
    r = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r, timeout=15) as resp:
            return resp.status, resp.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

def audit_count(action=None, actor_name=None):
    # fresh session every call -> bypasses REPEATABLE READ snapshot
    db = SessionLocal()
    try:
        q = db.query(AuditLog)
        if action: q = q.filter(AuditLog.action == action)
        if actor_name: q = q.filter(AuditLog.actor_name == actor_name)
        return q.count()
    finally:
        db.close()

def last_audit(action):
    db = SessionLocal()
    try:
        row = db.query(AuditLog).filter(AuditLog.action == action).order_by(AuditLog.id.desc()).first()
        return (row.actor_type, row.actor_name, (row.summary or "")[:55]) if row else None
    finally:
        db.close()

TS = str(int(time.time()))
EMAIL = f"flow_{TS}@example.com"
PW = "Passw0rd123"
print(f"Test user: {EMAIL}\n")

# ---- USER SIDE ----
print("【1】注册用户  POST /api/auth/register")
st, body = req("POST", "/api/auth/register", {"email": EMAIL, "password": PW, "display_name": "FlowTester"})
reg_ok = st == 201
print(f"    status={st}  {OK if reg_ok else FAIL}")
print(f"    审计 user.register -> {audit_count('user.register', EMAIL)} 条  {'OK' if audit_count('user.register', EMAIL)>=1 else 'FAIL'}")

print("【2】用户登录  POST /api/auth/login")
st, body = req("POST", "/api/auth/login", {"username": EMAIL, "password": PW}, form=True)
utoken = (json.loads(body).get("access_token") if st == 200 else None)
print(f"    status={st}  token={'已获取' if utoken else '缺失'}")
print(f"    审计 user.login -> {audit_count('user.login', EMAIL)} 条  {'OK' if audit_count('user.login', EMAIL)>=1 else 'FAIL'}")

print("【3】已登录用户提交保修  POST /api/warranty-registrations")
cfg = json.loads(req("GET", "/api/form")[1])
fields = cfg if isinstance(cfg, list) else cfg.get("fields", [])
answers = {}
for f in fields:
    k = f.get("field_key"); t = f.get("field_type")
    if t == "email": answers[k] = EMAIL
    elif t == "phone": answers[k] = "13800138000"
    elif t == "select":
        opts = [o for o in f.get("options", []) if o.get("enabled", True)]
        answers[k] = opts[0]["value"] if opts else "x"
    else: answers[k] = "flowval"
st, body = req("POST", "/api/warranty-registrations", {"language": "en", "answers": answers}, token=utoken)
rid = json.loads(body).get("id") if st == 201 else None
print(f"    status={st}  warranty_id={rid}")
print(f"    审计 warranty.submit -> {audit_count('warranty.submit', EMAIL)} 条  {'OK' if audit_count('warranty.submit', EMAIL)>=1 else 'FAIL'}")
print(f"    最近 warranty.submit: {last_audit('warranty.submit')}")

print("【4】查看我的保修  GET /api/auth/my-warranties")
st, body = req("GET", "/api/auth/my-warranties", token=utoken)
print(f"    status={st}  body_keys={list(json.loads(body).keys()) if st==200 else '?'}")
print(f"    审计 user.my-warranties -> {audit_count('user.my-warranties', EMAIL)} 条")

print("【5】注销账号  DELETE /api/auth/account")
st, body = req("DELETE", "/api/auth/account", {"password": PW}, token=utoken)
print(f"    status={st}  {OK if st==200 else FAIL}")
print(f"    审计 user.account.delete -> {audit_count('user.account.delete', EMAIL)} 条  {'OK' if audit_count('user.account.delete', EMAIL)>=1 else 'FAIL'}")
# verify session invalidated
st2, _ = req("GET", "/api/auth/my-warranties", token=utoken)
print(f"    注销后旧 token 再访问 -> {st2}  (期望 401)")

# ---- ADMIN SIDE ----
print("\n【6】管理员登录  POST /api/admin/login")
st, body = req("POST", "/api/admin/login", {"username": "admin", "password": "admin123"}, form=True)
atoken = (json.loads(body).get("access_token") if st == 200 else None)
print(f"    status={st}  token={'已获取' if atoken else '缺失'}")
print(f"    审计 admin.login -> {audit_count('admin.login', 'admin')} 条  {'OK' if audit_count('admin.login','admin')>=1 else 'FAIL'}")

print("【7】管理员分列查看审计日志  GET /api/admin/audit-logs")
st_a, body_a = req("GET", "/api/admin/audit-logs?actor_type=admin&page_size=5", token=atoken)
st_u, body_u = req("GET", "/api/admin/audit-logs?actor_type=user&page_size=5", token=atoken)
ta = json.loads(body_a) if st_a == 200 else {}
tu = json.loads(body_u) if st_u == 200 else {}
print(f"    管理员操作 Tab: status={st_a}  total={ta.get('total')}  本页={len(ta.get('items', []))}")
print(f"    用户操作 Tab:   status={st_u}  total={tu.get('total')}  本页={len(tu.get('items', []))}")
print(f"    分列可用: {'OK' if (st_a==200 and st_u==200 and ta.get('total',0)>=1 and tu.get('total',0)>=1) else 'FAIL'}")

# ---- CLEANUP ----
print("\n【8】清理测试数据")
db = SessionLocal()
if rid:
    reg = db.query(WarrantyRegistration).filter(WarrantyRegistration.id == rid).first()
    if reg: db.delete(reg)
for a in db.query(AuditLog).filter(AuditLog.actor_name == EMAIL).all():
    db.delete(a)
db.commit(); db.close()
print(f"    已删除测试保修(id={rid}) + 测试用户审计记录({EMAIL})")
print("\n全部流程走查完成。")
