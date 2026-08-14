"""Diagnostic #2: verify the audit-log READ path + role/permission assignment."""
from app.database import SessionLocal
from app.models import AdminUser, Role, RolePermission
from app.auth import create_access_token, get_account_version
from app.main import app
from fastapi.testclient import TestClient


def main():
    db = SessionLocal()
    print("== ADMINS ==")
    for a in db.query(AdminUser).all():
        rc = None
        if a.role_id:
            role = db.get(Role, a.role_id)
            rc = role.code if role else "<missing-role>"
        print(f"  id={a.id} username={a.username!r} role_id={a.role_id} role_code={rc} enabled={a.enabled}")
    print("== ROLES + PERMS ==")
    for r in db.query(Role).all():
        perms = sorted(p.permission_code for p in db.query(RolePermission).filter(RolePermission.role_id == r.id).all())
        print(f"  {r.code}: {perms}")
    db.close()

    # Find a super_admin
    db = SessionLocal()
    sa = None
    for a in db.query(AdminUser).all():
        if a.role_id:
            role = db.get(Role, a.role_id)
            if role and role.code == "super_admin":
                sa = a
                break
    db.close()

    if not sa:
        print("NO super_admin present -> cannot test read path as super_admin")
        return

    print(f"== READ TEST as super_admin '{sa.username}' ==")
    client = TestClient(app)
    tok = create_access_token({"sub": sa.username}, version=get_account_version(SessionLocal(), sa.username))
    for actor in (None, "admin", "user"):
        url = "/api/admin/audit-logs?page=1&page_size=3"
        if actor:
            url += f"&actor_type={actor}"
        r = client.get(url, headers={"Authorization": f"Bearer {tok}"})
        try:
            j = r.json()
        except Exception:
            j = {}
        print(f"  actor_type={actor!r} -> HTTP {r.status_code} total={j.get('total')} items={len(j.get('items', []))}")


if __name__ == "__main__":
    main()
