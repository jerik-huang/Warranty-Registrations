"""
Backend CRUD + RBAC verification for warranty registration management.
Tests:
  A. super_admin full CRUD (create / read / update / delete)
  B. unauthenticated write is rejected (401)
  C. viewer (read-only) cannot write/delete (403) but can read (200)
Run with the managed python env from the backend/ directory.
"""
import json
import sys
import urllib.request
import urllib.error

BASE = "http://localhost:8000"

ADMIN = ("admin", "admin123")
results = []


def log(name, ok, detail=""):
    results.append((name, ok, detail))
    print(f"[{'PASS' if ok else 'FAIL'}] {name}" + (f" -- {detail}" if detail else ""))


def request(method, path, token=None, data=None, raw=False):
    url = BASE + path
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    body = json.dumps(data).encode() if data is not None else None
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req) as resp:
            text = resp.read().decode()
            return resp.status, (text if raw else json.loads(text) if text else {})
    except urllib.error.HTTPError as e:
        text = e.read().decode()
        try:
            return e.code, json.loads(text)
        except Exception:
            return e.code, text


def login(username, password):
    import urllib.parse
    body = urllib.parse.urlencode({"username": username, "password": password}).encode()
    req = urllib.request.Request(
        BASE + "/api/admin/login",
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode())["access_token"]


def main():
    # ---- A. super_admin CRUD ----
    try:
        sa = login(*ADMIN)
    except Exception as e:
        log("admin login", False, str(e))
        return
    log("admin login", True)

    payload = {
        "answers": {
            "name": "CRUD Test",
            "email": "crudtest@example.com",
            "phone": "1234567890",
            "platform": "Amazon",
            "product": "001",
            "sn_code": "SN-CRUD-VERIFY-001",
        }
    }

    # create
    st, body = request("POST", "/api/admin/warranties", token=sa, data=payload)
    if st == 201 and "id" in body:
        wid = body["id"]
        log("create warranty (POST)", True, f"id={wid}")
    else:
        log("create warranty (POST)", False, f"status={st} body={body}")
        wid = None

    if wid is None:
        print("Aborting further CRUD checks.")
        return

    # read detail
    st, body = request("GET", f"/api/admin/warranties/{wid}", token=sa)
    log("read detail (GET)", st == 200 and body.get("name") == "CRUD Test",
        f"status={st} name={body.get('name') if isinstance(body, dict) else body}")

    # update
    upd = {
        "name": "CRUD Test Updated",
        "email": "crudupdated@example.com",
        "answers_json": [
            {"key": "name", "label": "Name", "value": "CRUD Test Updated", "displayValue": "CRUD Test Updated"},
            {"key": "email", "label": "Email", "value": "crudupdated@example.com", "displayValue": "crudupdated@example.com"},
            {"key": "phone", "label": "Phone", "value": "1234567890", "displayValue": "1234567890"},
            {"key": "platform", "label": "Platform", "value": "Amazon", "displayValue": "Amazon"},
            {"key": "product", "label": "Product", "value": "001", "displayValue": "001"},
            {"key": "sn_code", "label": "SN Code", "value": "SN-CRUD-VERIFY-001", "displayValue": "SN-CRUD-VERIFY-001"},
        ],
    }
    st, body = request("PUT", f"/api/admin/warranties/{wid}", token=sa, data=upd)
    ok = st == 200
    if ok:
        detail = body.get("answers_json", [])
        ok = any(a.get("value") == "CRUD Test Updated" for a in detail)
    log("update warranty (PUT)", ok, f"status={st}")

    # list contains it
    st, body = request("GET", "/api/admin/warranties", token=sa)
    found = any(it.get("id") == wid for it in body.get("items", []))
    log("list contains created (GET)", st == 200 and found, f"status={st} found={found}")

    # ---- B. unauthenticated write rejected ----
    st, _ = request("POST", "/api/admin/warranties", data=payload)
    log("unauthenticated create rejected", st in (401, 403), f"status={st}")

    # ---- C. viewer isolation ----
    # Find viewer role id and create a viewer admin via DB.
    from app.database import SessionLocal
    from app import models
    from app.auth import hash_password

    db = SessionLocal()
    viewer_role = db.query(models.Role).filter(models.Role.code == "viewer").first()
    if not viewer_role:
        log("viewer role exists", False, "no 'viewer' role seeded")
        db.close()
    else:
        role_id = viewer_role.id
        vu = models.AdminUser(
            username="viewer_verify_u2",
            password_hash=hash_password("viewer123"),
            role_id=role_id,
        )
        db.add(vu)
        db.commit()
        db.refresh(vu)
        vid = vu.id
        db.close()
        log("viewer role exists", True, f"role_id={role_id}")

        vt = login("viewer_verify_u2", "viewer123")
        log("viewer login", bool(vt))

        # viewer can read
        st, _ = request("GET", "/api/admin/warranties", token=vt)
        log("viewer can read (GET 200)", st == 200, f"status={st}")

        # viewer cannot delete
        st, _ = request("DELETE", f"/api/admin/warranties/{wid}", token=vt)
        log("viewer delete rejected (403)", st == 403, f"status={st}")

        # viewer cannot create
        st, _ = request("POST", "/api/admin/warranties", token=vt, data=payload)
        log("viewer create rejected (403)", st == 403, f"status={st}")

        # cleanup viewer
        db = SessionLocal()
        db.query(models.AdminUser).filter(models.AdminUser.id == vid).delete()
        db.commit()
        db.close()

    # ---- cleanup the CRUD test record ----
    st, _ = request("DELETE", f"/api/admin/warranties/{wid}", token=sa)
    log("delete warranty (DELETE) + cleanup", st in (200, 204), f"status={st}")
    st, body = request("GET", f"/api/admin/warranties/{wid}", token=sa)
    log("deleted record not found (404)", st == 404, f"status={st}")

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\n=== {passed}/{len(results)} checks passed ===")
    sys.exit(0 if passed == len(results) else 1)


if __name__ == "__main__":
    main()
