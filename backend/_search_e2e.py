import os, sys, json
sys.path.insert(0, os.path.dirname(__file__))
from datetime import datetime
from fastapi.testclient import TestClient
from app.main import app
from app.database import SessionLocal
from app.models import WarrantyRegistration, User

client = TestClient(app)
pid = os.getpid()

def make_user(suffix):
    email = f"search_{suffix}_{pid}@test.com"
    pw = "Test1234"
    r = client.post("/api/auth/register", json={"email": email, "password": pw, "display_name": suffix})
    assert r.status_code in (200, 201), (r.status_code, r.text)
    r = client.post("/api/auth/login", data={"username": email, "password": pw})
    assert r.status_code in (200, 201), (r.status_code, r.text)
    return email, r.json()["access_token"]

email1, tok1 = make_user("a")
email2, tok2 = make_user("b")
H1 = {"Authorization": f"Bearer {tok1}"}
H2 = {"Authorization": f"Bearer {tok2}"}

db = SessionLocal()
u1 = db.query(User).filter(User.email == email1).first()
u2 = db.query(User).filter(User.email == email2).first()
uid1, uid2 = u1.id, u2.id

w = [
    WarrantyRegistration(user_id=uid1, name="Alice Smith", email=email1, phone="111",
                         platform_value="PS5", product_value="Console", sn_code=f"SN-A-{pid}",
                         answers_json="[]", created_at=datetime.now()),
    WarrantyRegistration(user_id=uid1, name="Bob Jones", email=email1, phone="222",
                         platform_value="Xbox", product_value="Series X", sn_code=f"SN-B-{pid}",
                         answers_json="[]", created_at=datetime.now()),
    WarrantyRegistration(user_id=uid2, name="Alice Smith", email=email2, phone="333",
                         platform_value="PS5", product_value="Console", sn_code=f"SN-C-{pid}",
                         answers_json="[]", created_at=datetime.now()),
]
db.add_all(w)
db.commit()
for x in w:
    db.refresh(x)
db.close()

def get(h, q=None):
    url = "/api/auth/my-warranties"
    if q:
        url += f"?q={q}"
    return client.get(url, headers=h).json()

d = get(H1)
print("u1 list all total:", d["total"])
assert d["total"] == 2, d["total"]

d = get(H1, "Alice")
print("u1 search 'Alice' ->", d["total"], [i["name"] for i in d["items"]])
assert d["total"] == 1 and d["items"][0]["name"] == "Alice Smith"

d = get(H1, f"SN-B-{pid}")
print("u1 search SN-B ->", d["total"], [i["sn_code"] for i in d["items"]])
assert d["total"] == 1 and f"SN-B-{pid}" in d["items"][0]["sn_code"]

d = get(H1, "zzznomatch")
print("u1 no-match total:", d["total"])
assert d["total"] == 0

d = get(H1, "alice")
print("u1 case-insensitive 'alice' ->", d["total"])
assert d["total"] == 1

d = get(H2, "Alice")
print("u2 search 'Alice' (owns a different Alice) ->", d["total"])
assert d["total"] == 1
# critical: u1 must NEVER see u2's record
d = get(H1, "Alice")
assert d["total"] == 1, "ownership isolation broken"
assert all(i["sn_code"] != f"SN-C-{pid}" for i in d["items"]), "leaked other user's record"

# cleanup
db = SessionLocal()
db.query(WarrantyRegistration).filter(WarrantyRegistration.user_id.in_([uid1, uid2])).delete(synchronize_session=False)
for em in (email1, email2):
    u = db.query(User).filter(User.email == em).first()
    if u:
        db.delete(u)
db.commit()
db.close()
print("CLEANUP OK")
print("ALL SEARCH E2E PASS")
