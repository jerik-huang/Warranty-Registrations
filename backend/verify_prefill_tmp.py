"""Verify the name/email/phone pre-fill feature end-to-end against :8000."""
import json
import time
import urllib.request
import urllib.error

BASE = "http://localhost:8000"


def req(method, path, body=None, token=None):
    url = BASE + path
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    r = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r) as resp:
            return resp.status, json.loads(resp.read().decode() or "null")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode() or "null")
        except Exception:
            return e.code, None


def main():
    stamp = str(int(time.time()))
    email = f"prefill_{stamp}@example.com"
    name = "测试姓名" + stamp[-4:]
    phone = "138" + stamp[-8:]

    # 1) register with name + phone
    s, reg = req("POST", "/api/auth/register", {
        "email": email, "password": "Abcd1234",
        "display_name": name, "phone": phone,
    })
    print("register:", s, reg.get("email"), "| phone:", reg.get("phone"))

    # 2) login
    import urllib.parse
    login_body = urllib.parse.urlencode({"username": email, "password": "Abcd1234"})
    r = urllib.request.Request(
        BASE + "/api/auth/login",
        data=login_body.encode(),
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    with urllib.request.urlopen(r) as resp:
        login = json.loads(resp.read().decode())
    token = login["access_token"]
    print("login: token len", len(token))

    # 3) /me should return phone
    s, me = req("GET", "/api/auth/me", token=token)
    print("me: phone =", me.get("phone"), "| display_name =", me.get("display_name"))

    # 4) fetch form config
    s, form = req("GET", "/api/form")
    fields = form if isinstance(form, list) else []
    print("form fields:", [(f["field_key"], f["field_type"], f.get("required")) for f in fields])

    # 5) build answers: leave name/email/phone EMPTY (test prefill); fill others
    answers_empty = {}
    sn_uniq = "SN" + stamp
    for f in fields:
        k = f["field_key"]
        if k in ("name", "email", "phone"):
            continue
        if f["field_type"] == "single_select":
            opts = [o for o in f.get("options", []) if o.get("enabled", True)]
            answers_empty[k] = opts[0]["option_value"] if opts else "x"
        elif f["field_type"] == "multi_select":
            opts = [o for o in f.get("options", []) if o.get("enabled", True)]
            answers_empty[k] = [opts[0]["option_value"]] if opts else []
        elif k == "sn_code":
            answers_empty[k] = sn_uniq
        else:
            answers_empty[k] = "test"

    s, sub1 = req("POST", "/api/warranty-registrations", {"answers": answers_empty}, token=token)
    print("submit#1 (empty name/email/phone):", s, sub1)
    id1 = sub1.get("id")

    # 6) override submit (distinct SN to avoid uniqueness 409)
    answers_over = dict(answers_empty)
    answers_over["sn_code"] = sn_uniq + "_2"
    answers_over["name"] = "改后姓名"
    answers_over["email"] = "override@example.com"
    answers_over["phone"] = "13900000000"
    s, sub2 = req("POST", "/api/warranty-registrations", {"answers": answers_over}, token=token)
    print("submit#2 (overridden):", s, sub2)
    id2 = sub2.get("id")

    # 7) inspect my-warranties
    s, lst = req("GET", "/api/auth/my-warranties?page=1&page_size=50", token=token)
    items = lst.get("items", [])
    rec1 = next((i for i in items if i["id"] == id1), None)
    rec2 = next((i for i in items if i["id"] == id2), None)
    print("\n--- RESULT ---")
    if rec1:
        print(f"record#1 name={rec1.get('name')!r} email={rec1.get('email')!r} phone={rec1.get('phone')!r}")
        print(f"  expected name={name!r} email={email!r} phone={phone!r}")
        ok1 = (rec1.get("name") == name and rec1.get("email") == email and rec1.get("phone") == phone)
        print("  PREFILL OK:", ok1)
    if rec2:
        print(f"record#2 name={rec2.get('name')!r} email={rec2.get('email')!r} phone={rec2.get('phone')!r}")
        ok2 = (rec2.get("name") == "改后姓名" and rec2.get("email") == "override@example.com" and rec2.get("phone") == "13900000000")
        print("  OVERRIDE OK:", ok2)

    # 8) cleanup (delete both warranties; leave test user)
    for rid in (id1, id2):
        if rid:
            s, _ = req("DELETE", f"/api/auth/my-warranties/{rid}", token=token)
            print(f"cleanup warranty {rid}: {s}")


if __name__ == "__main__":
    main()
