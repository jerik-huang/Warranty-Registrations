"""A3 verification: prove the approval-workflow invariant.

1. A write op (role create / perm update / admin create) returns 202 and does NOT
   change the target tables until approved.
2. Only a super_admin can approve; a non-super-admin with role:write gets 403.
3. A viewer (read-only) gets 403 even trying to submit.
"""
import json
import urllib.request
import urllib.parse
import urllib.error

BASE = "http://localhost:8001"

def req(method, path, token=None, json_body=None, form=None):
    url = BASE + path
    data = None
    headers = {}
    if form is not None:
        data = urllib.parse.urlencode(form).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    elif json_body is not None:
        data = json.dumps(json_body).encode()
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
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

def login(username, password):
    st, body = req("POST", "/api/admin/login", form={"username": username, "password": password})
    assert st == 200, f"login {username} failed: {st} {body}"
    return body["access_token"]

def codes_roles(token):
    st, body = req("GET", "/api/admin/roles", token=token)
    assert st == 200, f"roles list failed: {st}"
    return sorted(r["code"] for r in body)

def pending_count(token):
    st, body = req("GET", "/api/admin/approval-requests?status=pending", token=token)
    assert st == 200, f"approval list failed: {st}"
    return len(body), body

def admins_count(token):
    st, body = req("GET", "/api/admin/admins", token=token)
    assert st == 200, f"admins list failed: {st}"
    return len(body)

results = []
def check(name, cond, detail=""):
    results.append((name, cond, detail))
    print(f"[{'PASS' if cond else 'FAIL'}] {name} {detail}")

# --- super_admin session ---
A = login("admin", "admin123")
check("super_admin login", True)

base_codes = codes_roles(A)
base_pending, _ = pending_count(A)
print("base roles:", base_codes, "| base pending:", base_pending)

# 1) Create role -> pending, NO data change yet
st, body = req("POST", "/api/admin/roles", token=A, json_body={
    "code": "ztest_mgr", "name": "ZTest Manager", "description": "tmp",
    "permissions": ["role:read", "role:write", "warranty:read"]})
check("create role returns 202", st == 202, f"st={st} body={body}")
req_id = body.get("id")
after_create_codes = codes_roles(A)
check("role NOT in table while pending", "ztest_mgr" not in after_create_codes,
      f"codes={after_create_codes}")
after_pending, _ = pending_count(A)
check("pending count +1 after submit", after_pending == base_pending + 1,
      f"before={base_pending} after={after_pending}")

# 2) Approve -> data now changes
st, body = req("POST", f"/api/admin/approval-requests/{req_id}/approve",
               token=A, json_body={"note": "ok"})
check("super_admin approve returns 200", st == 200, f"st={st} body={body}")
check("approved status set", body.get("status") == "approved", f"status={body.get('status')}")
approved_codes = codes_roles(A)
check("role NOW in table after approve", "ztest_mgr" in approved_codes,
      f"codes={approved_codes}")

# 3) Permission update -> pending -> approved.
# The roles list does not expose the numeric id, so get the role id from the
# approval request's target_id (set when super_admin approved the creation).
st, pend = req("GET", "/api/admin/approval-requests", token=A)
created_req = next((x for x in pend if x["id"] == req_id), None)
role_id = int(created_req["target_id"])
check("found ztest_mgr role id", role_id is not None, f"role_id={role_id}")
st, body = req("PUT", f"/api/admin/roles/{role_id}/permissions", token=A,
               json_body={"permissions": ["role:read", "audit:read"]})
check("perm update returns 202", st == 202, f"st={st} body={body}")
# still pending -> not applied yet: fetch roles, perms should be original set
st, roles2 = req("GET", "/api/admin/roles", token=A)
zm = next(r for r in roles2 if r["code"] == "ztest_mgr")
check("perms NOT changed while pending",
      set(zm["permissions"]) == {"role:read", "role:write", "warranty:read"},
      f"perms={zm['permissions']}")
# approve
st, body = req("POST", f"/api/admin/approval-requests/{body['id']}/approve",
               token=A, json_body={"note": "ok"})
check("perm update approved 200", st == 200, f"st={st}")
st, roles3 = req("GET", "/api/admin/roles", token=A)
zm = next(r for r in roles3 if r["code"] == "ztest_mgr")
check("perms changed after approve",
      set(zm["permissions"]) == {"role:read", "audit:read"}, f"perms={zm['permissions']}")

# 4) Re-grant role:write to ztest_mgr so the manager can SUBMIT (but still not approve)
st, body = req("PUT", f"/api/admin/roles/{role_id}/permissions", token=A,
               json_body={"permissions": ["role:read", "role:write", "audit:read", "warranty:read"]})
check("regrant perm update 202", st == 202, f"st={st}")
st, body = req("POST", f"/api/admin/approval-requests/{body['id']}/approve",
               token=A, json_body={"note": "ok"})
check("regrant approved 200", st == 200, f"st={st}")

# 5) Create a manager admin (role ztest_mgr -> role:write, not super_admin)
st, body = req("POST", "/api/admin/admins", token=A, json_body={
    "username": "ztest_mgr1", "password": "secret123", "role_code": "ztest_mgr", "enabled": True})
check("create admin returns 202", st == 202, f"st={st} body={body}")
adm_before = admins_count(A)
st, body = req("POST", f"/api/admin/approval-requests/{body['id']}/approve",
               token=A, json_body={"note": "ok"})
check("admin create approved 200", st == 200, f"st={st}")
adm_after = admins_count(A)
check("admin count +1 after approve", adm_after == adm_before + 1, f"{adm_before}->{adm_after}")

# 5) Non-super-admin (ztest_mgr1) can SUBMIT but CANNOT APPROVE
M = login("ztest_mgr1", "secret123")
check("manager login", True)
st, body = req("POST", "/api/admin/roles", token=M, json_body={
    "code": "ztest_by_mgr", "name": "by mgr", "permissions": ["warranty:read"]})
check("manager can submit (202)", st == 202, f"st={st} body={body}")
mgr_req_id = body.get("id")
st, body = req("POST", f"/api/admin/approval-requests/{mgr_req_id}/approve",
               token=M, json_body={"note": "try"})
check("manager CANNOT approve (403)", st == 403, f"st={st}")
# confirm still pending & not applied
st, roles4 = req("GET", "/api/admin/roles", token=A)
check("ztest_by_mgr NOT created by manager approve",
      not any(r["code"] == "ztest_by_mgr" for r in roles4))

# 6) Viewer (read-only) cannot even submit
# create a viewer admin
st, body = req("POST", "/api/admin/admins", token=A, json_body={
    "username": "ztest_viewer1", "password": "secret123", "role_code": "viewer", "enabled": True})
check("create viewer admin 202", st == 202, f"st={st}")
st, body = req("POST", f"/api/admin/approval-requests/{body['id']}/approve",
               token=A, json_body={"note": "ok"})
check("viewer admin approved 200", st == 200, f"st={st}")
V = login("ztest_viewer1", "secret123")
check("viewer login", True)
st, body = req("POST", "/api/admin/roles", token=V, json_body={
    "code": "ztest_by_viewer", "name": "x", "permissions": ["warranty:read"]})
check("viewer CANNOT submit (403)", st == 403, f"st={st} body={body}")

# 7) Reject path: rejected request does not apply
st, body = req("POST", "/api/admin/roles", token=A, json_body={
    "code": "ztest_reject", "name": "r", "permissions": ["warranty:read"]})
rej_id = body["id"]
st, body = req("POST", f"/api/admin/approval-requests/{rej_id}/reject",
               token=A, json_body={"note": "no"})
check("reject returns 200", st == 200, f"st={st}")
check("rejected status", body.get("status") == "rejected", f"status={body.get('status')}")
st, roles5 = req("GET", "/api/admin/roles", token=A)
check("rejected request did NOT create role",
      not any(r["code"] == "ztest_reject" for r in roles5))

print("\n=== SUMMARY ===")
passed = sum(1 for _, c, _ in results if c)
failed = [n for n, c, _ in results if not c]
print(f"{passed}/{len(results)} checks passed")
if failed:
    print("FAILED:", failed)
else:
    print("ALL PASS - approval invariant holds.")
