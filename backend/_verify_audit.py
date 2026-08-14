import json
import urllib.parse
import urllib.request

BASE = "http://127.0.0.1:8000"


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


print("=== 1) login (good creds) ===")
st, body = req("POST", "/api/admin/login", form={"username": "admin", "password": "admin123"})
assert st == 200, f"login failed: {st} {body}"
token = body["access_token"]
print("  login OK, token len =", len(token))

print("=== 2) audit-logs BEFORE field creation ===")
st, body = req("GET", "/api/admin/audit-logs?page_size=5", token=token)
assert st == 200, f"audit list failed: {st} {body}"
before = body["total"]
print("  total records =", before)
for it in body["items"][:3]:
    print(f"   - {it['created_at']} | {it['actor_name']} | {it['action']} | {it['summary']}")

print("=== 3) create a test form field (triggers field.create audit) ===")
st, body = req(
    "POST",
    "/api/admin/form-fields",
    token=token,
    json_body={
        "field_key": "audit_test_xyz",
        "label": "Audit Test Field",
        "field_type": "text",
        "required": False,
        "enabled": True,
        "sort_order": 99,
    },
)
assert st in (200, 201), f"field create failed: {st} {body}"
fid = body["id"]
print("  created field id =", fid)

print("=== 4) audit-logs AFTER (should show login + field.create) ===")
st, body = req("GET", "/api/admin/audit-logs?page_size=5", token=token)
assert st == 200
after = body["total"]
print(f"  total records = {after} (was {before}, +{after - before})")
actions = [it["action"] for it in body["items"]]
print("  recent actions:", actions)
assert "field.create" in actions, "field.create audit missing!"
login_with_detail = next(
    (it for it in body["items"] if it["action"] == "admin.login"), None
)
assert login_with_detail and login_with_detail.get("ip"), "login audit missing ip"

print("=== 5) expand detail_json of field.create ===")
st, body = req("GET", "/api/admin/audit-logs?action=field.create", token=token)
assert st == 200
assert body["total"] >= 1, "filter action=field.create returned nothing"
item = body["items"][0]
print("  summary:", item["summary"])
print("  detail_json keys:", list((item.get("detail_json") or {}).keys()))

print("=== 6) update the field (triggers field.update with before/after) ===")
st, body = req(
    "PATCH",
    f"/api/admin/form-fields/{fid}",
    token=token,
    json_body={"enabled": False, "label": "Audit Test Field (disabled)"},
)
assert st == 200, f"field update failed: {st} {body}"
st, body = req("GET", "/api/admin/audit-logs?action=field.update", token=token)
assert st == 200 and body["total"] >= 1
upd = body["items"][0]
print("  update summary:", upd["summary"])
print("  update detail:", json.dumps(upd["detail_json"], ensure_ascii=False)[:200])

print("=== 7) cleanup test field from DB ===")
from app.database import SessionLocal
from app.models import FormField
db = SessionLocal()
db.query(FormField).filter(FormField.field_key == "audit_test_xyz").delete()
db.commit()
db.close()
print("  deleted test field")

print("\n[PASS] Audit logging verified end-to-end.")
