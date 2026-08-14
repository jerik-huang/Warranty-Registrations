"""Remove A3 verification artifacts from the database (ztest_* roles/admins/requests)."""
from app.database import SessionLocal
from app.models import AdminUser, ApprovalRequest, Role, RolePermission

def main():
    db = SessionLocal()
    try:
        # 1) admins (FK to roles) first
        adm = db.query(AdminUser).filter(AdminUser.username.like("ztest_%")).all()
        print(f"deleting admins: {[a.username for a in adm]}")
        for a in adm:
            db.delete(a)
        # 2) role_permissions + roles
        roles = db.query(Role).filter(Role.code.like("ztest_%")).all()
        print(f"deleting roles: {[r.code for r in roles]}")
        for r in roles:
            db.query(RolePermission).filter(RolePermission.role_id == r.id).delete()
            db.delete(r)
        # 3) approval requests created during testing
        reqs = db.query(ApprovalRequest).filter(ApprovalRequest.summary.like("%ztest%")).all()
        print(f"deleting approval_requests: {len(reqs)}")
        for x in reqs:
            db.delete(x)
        db.commit()
        print("CLEANUP DONE")
        # sanity
        print("remaining roles:", [r.code for r in db.query(Role).all()])
        print("remaining admins:", [a.username for a in db.query(AdminUser).all()])
        print("remaining requests:", db.query(ApprovalRequest).count())
    finally:
        db.close()

if __name__ == "__main__":
    main()
