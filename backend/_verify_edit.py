"""Verify the role EDIT flow now works (was broken: used id=0)."""
import json, urllib.request, urllib.parse, urllib.error
BASE="http://localhost:8001"
def req(m,p,t=None,j=None,f=None):
    d=None;h={}
    if f: d=urllib.parse.urlencode(f).encode(); h["Content-Type"]="application/x-www-form-urlencoded"
    elif j is not None: d=json.dumps(j).encode(); h["Content-Type"]="application/json"
    if t: h["Authorization"]=f"Bearer {t}"
    r=urllib.request.Request(BASE+p,data=d,headers=h,method=m)
    try:
        with urllib.request.urlopen(r) as resp: return resp.status, json.loads(resp.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        b=e.read().decode()
        try: b=json.loads(b)
        except: pass
        return e.code, b
A=req("POST","/api/admin/login",f={"username":"admin","password":"admin123"})[1]["access_token"]
# get ztest_mgr id
st,roles=req("GET","/api/admin/roles",t=A)
zm=next(r for r in roles if r["code"]=="ztest_mgr")
rid=zm["id"]; print("ztest_mgr id =",rid,"current name =",zm["name"])
# edit name -> pending
st,b=req("PUT",f"/api/admin/roles/{rid}",t=A,j={"name":"ZTest Manager EDITED","description":"edited"})
print("edit submit status =",st,"(expect 202)")
assert st==202, b
# not applied yet
st,roles=req("GET","/api/admin/roles",t=A)
zm=next(r for r in roles if r["code"]=="ztest_mgr")
print("name BEFORE approve =",zm["name"],"(expect unchanged)")
assert zm["name"]!="ZTest Manager EDITED"
# approve
req_id=b["id"]
st,b=req("POST",f"/api/admin/approval-requests/{req_id}/approve",t=A,j={"note":"ok"})
print("approve status =",st,"->",b.get("status"))
# applied now
st,roles=req("GET","/api/admin/roles",t=A)
zm=next(r for r in roles if r["code"]=="ztest_mgr")
print("name AFTER approve =",zm["name"],"(expect ZTest Manager EDITED)")
ok = st==200 and zm["name"]=="ZTest Manager EDITED"
print("\nRESULT:", "PASS - edit flow works" if ok else "FAIL")
