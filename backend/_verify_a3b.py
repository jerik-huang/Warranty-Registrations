"""Focused follow-up: prove a role:write NON-super-admin can SUBMIT (202)
but CANNOT APPROVE (403). Reuses existing DB state from the first run."""
import json, urllib.request, urllib.parse, urllib.error

BASE = "http://localhost:8001"

def req(method, path, token=None, json_body=None, form=None):
    url = BASE + path
    data = None; headers = {}
    if form is not None:
        data = urllib.parse.urlencode(form).encode(); headers["Content-Type"]="application/x-www-form-urlencoded"
    elif json_body is not None:
        data = json.dumps(json_body).encode(); headers["Content-Type"]="application/json"
    if token: headers["Authorization"]=f"Bearer {token}"
    r = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r) as resp:
            return resp.status, json.loads(resp.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        b=e.read().decode()
        try: b=json.loads(b)
        except Exception: pass
        return e.code, b

def login(u,p):
    st,b=req("POST","/api/admin/login",form={"username":u,"password":p})
    assert st==200, f"login {u}: {st} {b}"
    return b["access_token"]

A = login("admin","admin123")
# find ztest_mgr role id from existing approval request target_id
st, pend = req("GET","/api/admin/approval-requests",token=A)
zreq = next(x for x in pend if x["action_type"]=="role_create" and "ztest_mgr" in (x["summary"] or ""))
role_id = int(zreq["target_id"])
print("ztest_mgr role_id =", role_id)

# regrant role:write
st,b=req("PUT",f"/api/admin/roles/{role_id}/permissions",token=A,
         json_body={"permissions":["role:read","role:write","audit:read","warranty:read"]})
print("regrant submit:", st, b.get("id"))
st,b=req("POST",f"/api/admin/approval-requests/{b['id']}/approve",token=A,json_body={"note":"ok"})
print("regrant approve:", st, b.get("status"))

# login as manager (ztest_mgr1) which now has role:write (but not super_admin)
M = login("ztest_mgr1","secret123")
# submit a role create
st,b=req("POST","/api/admin/roles",token=M,
         json_body={"code":"ztest_mgr_submit","name":"submitted by mgr","permissions":["warranty:read"]})
print(f"\n[manager submit] status={st} (expect 202)")
mgr_req = b.get("id")
# try to approve as manager -> expect 403
st2,b2=req("POST",f"/api/admin/approval-requests/{mgr_req}/approve",token=M,json_body={"note":"try"})
print(f"[manager approve] status={st2} (expect 403)")
# role must NOT be created (still pending)
st3,roles=req("GET","/api/admin/roles",token=A)
created = any(r["code"]=="ztest_mgr_submit" for r in roles)
print(f"[role not created by manager] created={created} (expect False)")

ok = (st==202) and (st2==403) and (not created)
print("\nRESULT:", "PASS - role:write user can submit but not approve" if ok else "FAIL")
