import os, sys, json, urllib.request
sys.path.insert(0, os.path.dirname(__file__))
from app.database import SessionLocal
from app.models import AuditLog, WarrantyRegistration

BASE = "http://127.0.0.1:8000"
db = SessionLocal()

def get_json(url):
    with urllib.request.urlopen(url, timeout=10) as r:
        return json.loads(r.read().decode())

def post_json(url, obj):
    data = json.dumps(obj).encode()
    req = urllib.request.Request(url, data=data,
                                 headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

cfg = get_json(f"{BASE}/api/form")
fields = cfg if isinstance(cfg, list) else cfg.get("fields", [])
answers = {}
for f in fields:
    key = f.get("field_key"); t = f.get("field_type")
    if t == "email":
        answers[key] = "e2e8000@example.com"
    elif t == "phone":
        answers[key] = "13800138000"
    elif t == "select":
        opts = [o for o in f.get("options", []) if o.get("enabled", True)]
        answers[key] = opts[0]["value"] if opts else "x"
    else:
        answers[key] = "e2e8000"
print("fields:", len(fields), "| answers:", list(answers.keys()))

before = db.query(AuditLog).filter(AuditLog.action == "warranty.submit").count()
st, body = post_json(f"{BASE}/api/warranty-registrations",
                     {"language": "en", "answers": answers})
print("submit status:", st, "| body:", body[:200])
after = db.query(AuditLog).filter(AuditLog.action == "warranty.submit").count()
print(f"warranty.submit before={before} after={after} -> {'OK' if after > before else 'FAIL'}")

rid = None
try:
    rid = json.loads(body).get("id")
except Exception:
    pass
if rid:
    reg = db.query(WarrantyRegistration).filter(WarrantyRegistration.id == rid).first()
    if reg:
        db.delete(reg)
for a in db.query(AuditLog).filter(
        AuditLog.action == "warranty.submit",
        AuditLog.actor_name == "e2e8000@example.com").all():
    db.delete(a)
db.commit()
print("cleanup done")
db.close()
