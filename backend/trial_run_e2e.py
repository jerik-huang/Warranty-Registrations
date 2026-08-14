# -*- coding: utf-8 -*-
"""
系统试运行 E2E 执行脚本（QA 试运行专用，2026-08-13）
目标实例：http://127.0.0.1:8030（全新启动的当前代码实例）
覆盖：普通用户端 U-01~U-21、管理员端 A-01~A-25、权限专项 P-01~P-10
输出：backend/trial_run_results.txt（全新文件，不覆盖任何现有文件）
"""
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

BASE = "http://127.0.0.1:8030"
TS = str(int(time.time()))
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "trial_run_results.txt")

# 测试专用数据（时间戳隔离，避免污染真实数据）
USER_EMAIL = f"qa_user_{TS}@example.com"
USER_PW = "QaPassw0rd123"
USER2_EMAIL = f"qa_user2_{TS}@example.com"
ADMIN_NEW = f"qa_admin_{TS}"
ADMIN_NEW_PW = "QaAdmin123"
ROLE_NEW = f"qa_role_{TS}"
SN_1 = f"QA-SN-{TS}-01"
SN_2 = f"QA-SN-{TS}-02"

results = []  # (用例编号, 名称, 结果, 详情)


def record(case, name, ok, detail=""):
    results.append((case, name, "PASS" if ok else "FAIL", detail))
    print(f"[{'PASS' if ok else 'FAIL'}] {case} {name} :: {detail}")


def req(method, path, data=None, token=None, form=False, timeout=15):
    """通用 HTTP 请求。返回 (status, json_or_text, raw_bytes)。"""
    url = BASE + path
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    body = None
    if data is not None:
        if form:
            body = urllib.parse.urlencode(data).encode()
            headers["Content-Type"] = "application/x-www-form-urlencoded"
        else:
            body = json.dumps(data).encode()
            headers["Content-Type"] = "application/json"
    r = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        t0 = time.time()
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            raw = resp.read()
            dt = (time.time() - t0) * 1000
            try:
                return resp.status, json.loads(raw.decode("utf-8")), raw, dt
            except Exception:
                return resp.status, raw.decode("utf-8", "replace"), raw, dt
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw.decode("utf-8")), raw, 0.0
        except Exception:
            return e.code, raw.decode("utf-8", "replace"), raw, 0.0
    except Exception as e:
        return -1, {"detail": f"NETWORK_ERROR: {e}"}, b"", 0.0


def login_admin(username, password):
    st, body, _, _ = req("POST", "/api/admin/login", {"username": username, "password": password}, form=True)
    if st == 200 and isinstance(body, dict):
        return body.get("access_token")
    return None


def login_user(email, password):
    st, body, _, _ = req("POST", "/api/auth/login", {"username": email, "password": password}, form=True)
    if st == 200 and isinstance(body, dict):
        return body.get("access_token")
    return None


def db_query(sql):
    """只读/受控数据库查询，用于审计与落地校验。"""
    from app.database import SessionLocal
    from sqlalchemy import text
    db = SessionLocal()
    try:
        return [dict(r._mapping) for r in db.execute(text(sql)).fetchall()]
    finally:
        db.close()


def fmt(obj):
    if isinstance(obj, dict):
        return json.dumps(obj, ensure_ascii=False)[:220]
    return str(obj)[:220]


def main():
    # 限流窗口保护：若距上次运行不足 60s，注册/登录接口可能 429。
    # 限流为系统特性（见 ratelimit.py），此处等待窗口重置以保证用例结果干净。
    print("=== 等待限流窗口重置（65s）===")
    time.sleep(65)
    print(f"=== 系统试运行 E2E  时间戳={TS}  实例={BASE} ===")

    # =========================================================
    # 普通用户端
    # =========================================================
    print("\n---- 普通用户端 U-01~U-21 ----")

    # U-01 注册
    st, body, _, _ = req("POST", "/api/auth/register",
                         {"email": USER_EMAIL, "password": USER_PW, "display_name": "QA Tester", "phone": "13800138000"})
    verify_token = (body or {}).get("verify_token") if isinstance(body, dict) else None
    record("U-01", "注册", st == 201 and isinstance(body, dict) and body.get("id") and verify_token,
           f"status={st} id={body.get('id') if isinstance(body, dict) else '?'} has_token={bool(verify_token)}")

    # U-02 重复邮箱注册
    st, body, _, _ = req("POST", "/api/auth/register", {"email": USER_EMAIL, "password": USER_PW})
    record("U-02", "重复邮箱注册", st == 409, f"status={st}")

    # U-03 弱密码注册
    st, body, _, _ = req("POST", "/api/auth/register", {"email": f"qa_weak_{TS}@example.com", "password": "abc"})
    record("U-03", "弱密码注册", st == 422, f"status={st}")

    # U-04 邮箱验证
    st, body, _, _ = req("POST", "/api/auth/verify-email", {"token": verify_token})
    record("U-04", "邮箱验证", st == 200 and isinstance(body, dict) and body.get("email") == USER_EMAIL,
           f"status={st} email={body.get('email') if isinstance(body, dict) else '?'}")
    # token 一次性
    st2, body2, _, _ = req("POST", "/api/auth/verify-email", {"token": verify_token})
    record("U-04b", "验证token一次性", st2 == 400, f"status={st2}")

    # U-05 用户登录
    utoken = login_user(USER_EMAIL, USER_PW)
    record("U-05", "用户登录", utoken is not None, f"token={'OK' if utoken else 'NONE'}")

    # U-06 错误密码登录
    st, body, _, _ = req("POST", "/api/auth/login", {"username": USER_EMAIL, "password": "WrongPass123"}, form=True)
    record("U-06", "错误密码登录", st == 401, f"status={st}")

    # U-07 获取个人信息
    st, body, _, _ = req("GET", "/api/auth/me", token=utoken)
    record("U-07", "获取个人信息", st == 200 and isinstance(body, dict) and body.get("email") == USER_EMAIL,
           f"status={st} email={body.get('email') if isinstance(body, dict) else '?'}")

    # U-08 登出 -> 旧 token 失效
    st, body, _, _ = req("POST", "/api/auth/logout", token=utoken)
    st2, _, _, _ = req("GET", "/api/auth/me", token=utoken)
    record("U-08", "登出且旧token失效", st == 200 and st2 == 401, f"logout={st} 旧token={st2}")

    # 重新登录（后续用例需要）
    utoken = login_user(USER_EMAIL, USER_PW)
    if not utoken:
        record("U-08b", "重新登录(续)", False, "无法获得 token，后续用户用例跳过")

    # U-09 忘记密码
    st, body, _, _ = req("POST", "/api/auth/forgot-password", {"email": USER_EMAIL})
    generic_ok = st == 200 and isinstance(body, dict) and "reset_token" not in body
    record("U-09", "忘记密码(不泄露token)", generic_ok, f"status={st} has_reset_token={'reset_token' in (body or {})}")

    # U-10 重置密码（dev_return_reset_token=False，无法从响应取 token；从 user_tokens 表取 reset_password 最新 token）
    rows = db_query(
        f"SELECT token FROM user_tokens WHERE user_id=(SELECT id FROM users WHERE email='{USER_EMAIL}') "
        f"AND token_type='reset_password' ORDER BY id DESC LIMIT 1"
    )
    if rows:
        reset_token = rows[0]["token"]
        st, body, _, _ = req("POST", "/api/auth/reset-password", {"token": reset_token, "new_password": "NewPassw0rd999"})
        st_old, _, _, _ = req("POST", "/api/auth/login", {"username": USER_EMAIL, "password": USER_PW}, form=True)
        st_new, _, _, _ = req("POST", "/api/auth/login", {"username": USER_EMAIL, "password": "NewPassw0rd999"}, form=True)
        record("U-10", "重置密码", st == 200 and st_old == 401 and st_new == 200,
               f"reset={st} 旧密码={st_old} 新密码={st_new}")
        USER_PW_NEW = "NewPassw0rd999"
        utoken = login_user(USER_EMAIL, "NewPassw0rd999")  # 用新密码重新登录
    else:
        USER_PW_NEW = USER_PW
        record("U-10", "重置密码", False, "未在 user_tokens 找到 reset_password token")
        utoken = login_user(USER_EMAIL, USER_PW)

    # U-11 提交保修登记（登录态）
    answers = {"name": "QA Tester", "email": USER_EMAIL, "phone": "13800138000",
               "platform": "Amazon", "product": "001", "sn_code": SN_1}
    st, body, _, _ = req("POST", "/api/warranty-registrations", {"answers": answers}, token=utoken)
    rid = body.get("id") if isinstance(body, dict) else None
    record("U-11", "提交保修登记(登录)", st == 201 and rid, f"status={st} id={rid}")

    # U-12 缺必填字段（匿名提交，避免登录态预填干扰）
    bad_answers = {"name": "QA Tester", "platform": "Amazon", "product": "001", "sn_code": f"QA-SN-X-{TS}"}
    st, body, _, _ = req("POST", "/api/warranty-registrations", {"answers": bad_answers})
    record("U-12", "缺必填字段(匿名)", st == 422, f"status={st} detail={fmt(body)}")

    # U-12b 登录态缺省字段预填（设计特性：登录用户 email/phone 后端兜底填充）
    st, body, _, _ = req("POST", "/api/warranty-registrations",
                         {"answers": {"name": "QA Tester", "platform": "Amazon", "product": "001",
                                      "sn_code": f"QA-SN-{TS}-PREFILL"}},
                         token=utoken)
    pref_id = body.get("id") if isinstance(body, dict) else None
    record("U-12b", "登录态缺省字段预填", st == 201 and pref_id,
           f"status={st} id={pref_id}（预填 email/phone 应为本人在册值）")
    # 校验预填结果
    st_d, body_d, _, _ = req("GET", f"/api/auth/my-warranties/{pref_id}", token=utoken)
    pref_email_ok = isinstance(body_d, dict) and body_d.get("email") == USER_EMAIL
    record("U-12c", "预填值校验", st_d == 200 and pref_email_ok,
           f"status={st_d} email={body_d.get('email') if isinstance(body_d, dict) else '?'}")

    # U-13 序列号查重
    st, body, _, _ = req("POST", "/api/warranty-registrations", {"answers": answers}, token=utoken)
    record("U-13", "序列号查重", st == 409, f"status={st}")

    # U-14 匿名提交
    anon_answers = {"name": "Anon", "email": f"anon_{TS}@example.com", "phone": "13900139000",
                    "platform": "eBay", "product": "002", "sn_code": SN_2}
    st, body, _, _ = req("POST", "/api/warranty-registrations", {"answers": anon_answers})
    anon_id = body.get("id") if isinstance(body, dict) else None
    record("U-14", "匿名提交", st == 201 and anon_id, f"status={st} id={anon_id}")

    # U-15 我的保修列表
    st, body, _, _ = req("GET", "/api/auth/my-warranties?page=1&page_size=10", token=utoken)
    total = body.get("total") if isinstance(body, dict) else None
    items = body.get("items") if isinstance(body, dict) else []
    in_list = any(it.get("id") == rid for it in items)
    record("U-15", "我的保修列表", st == 200 and total is not None and in_list,
           f"status={st} total={total} 含新记录={in_list}")

    # U-16 我的保修详情
    st, body, _, _ = req("GET", f"/api/auth/my-warranties/{rid}", token=utoken)
    record("U-16", "我的保修详情", st == 200 and isinstance(body, dict) and body.get("id") == rid,
           f"status={st}")

    # U-17 越权访问他人保修（用第二个用户）
    st2user, body2, _, _ = req("POST", "/api/auth/register",
                               {"email": USER2_EMAIL, "password": "QaPassw0rd123"})
    utoken2 = login_user(USER2_EMAIL, "QaPassw0rd123")
    st, body, _, _ = req("GET", f"/api/auth/my-warranties/{rid}", token=utoken2)
    record("U-17", "越权访问他人保修", st == 403, f"status={st}")

    # U-18 编辑保修（保留原值）：只改 phone，其余字段回传原值
    edit_answers = {"name": "QA Tester", "email": USER_EMAIL, "phone": "13700137000",
                    "platform": "Amazon", "product": "001", "sn_code": SN_1}
    st, body, _, _ = req("PUT", f"/api/auth/my-warranties/{rid}", {"answers": edit_answers}, token=utoken)
    edit_ok = (st == 200 and isinstance(body, dict)
               and body.get("phone") == "13700137000"
               and body.get("name") == "QA Tester"
               and body.get("sn_code") == SN_1
               and body.get("product") == "001")
    record("U-18", "编辑保留原值", edit_ok,
           f"status={st} phone={body.get('phone') if isinstance(body, dict) else '?'} name={body.get('name') if isinstance(body, dict) else '?'}")

    # U-19 编辑改 SN 冲突
    conflict_answers = {"name": "QA Tester", "email": USER_EMAIL, "phone": "13700137000",
                        "platform": "Amazon", "product": "001", "sn_code": SN_2}
    st, body, _, _ = req("PUT", f"/api/auth/my-warranties/{rid}", {"answers": conflict_answers}, token=utoken)
    record("U-19", "编辑SN冲突", st == 409, f"status={st}")

    # U-20 删除保修（本人）
    st, body, _, _ = req("DELETE", f"/api/auth/my-warranties/{rid}", token=utoken)
    st2, _, _, _ = req("GET", f"/api/auth/my-warranties/{rid}", token=utoken)
    record("U-20", "删除保修", st == 200 and st2 == 404, f"delete={st} 再查={st2}")

    # U-21 越权删除（用户2 删除匿名记录? 用用户2删用户1的已删记录 -> 404；另造一条验证 403）
    st, body, _, _ = req("POST", "/api/warranty-registrations",
                         {"answers": {"name": "QA Tester", "email": USER_EMAIL, "phone": "13600136000",
                                      "platform": "Amazon", "product": "001", "sn_code": f"QA-SN-{TS}-03"}},
                         token=utoken)
    rid2 = body.get("id") if isinstance(body, dict) else None
    st, body, _, _ = req("DELETE", f"/api/auth/my-warranties/{rid2}", token=utoken2)
    record("U-21", "越权删除", st == 403, f"status={st}")

    # =========================================================
    # 权限专项（需要 admin token）
    # =========================================================
    print("\n---- 权限专项 P-01~P-10 ----")

    atoken = login_admin("admin", "050331Ada")
    record("P-00", "admin登录(前置)", atoken is not None, f"token={'OK' if atoken else 'NONE'}")
    vtoken = login_admin("jerik_huang", "admin123")
    record("P-00b", "viewer登录(前置)", vtoken is not None, f"token={'OK' if vtoken else 'NONE'}")

    # P-01 普通用户 token 访问管理接口
    st, body, _, _ = req("GET", "/api/admin/warranties", token=utoken2)
    record("P-01", "普通用户token访问管理接口", st in (401, 403), f"status={st}")

    # P-02 无 token 访问管理接口
    st, body, _, _ = req("GET", "/api/admin/audit-logs")
    record("P-02", "无token访问管理接口", st == 401, f"status={st}")

    # P-03 viewer 写操作（新建角色）
    st, body, _, _ = req("POST", "/api/admin/roles", {"code": f"nope_{TS}", "permissions": []}, token=vtoken)
    record("P-03", "viewer写操作被拒", st == 403, f"status={st}")

    # P-04 viewer 导出
    st, raw, _, _ = req("GET", "/api/admin/warranties/export?format=csv", token=vtoken)
    record("P-04", "viewer导出被拒", st == 403, f"status={st}")

    # P-05 viewer 读操作
    st, body, _, _ = req("GET", "/api/admin/warranties", token=vtoken)
    record("P-05", "viewer读操作允许", st == 200, f"status={st}")

    # P-06 viewer 审批（需要先有 pending 请求，先造一个 role create 由 admin 发起）
    st, body, _, _ = req("POST", "/api/admin/roles", {"code": f"qa_pending_{TS}", "permissions": ["warranty:read"]}, token=atoken)
    pending_id = body.get("id") if isinstance(body, dict) else None
    st, body, _, _ = req("POST", f"/api/admin/approval-requests/{pending_id}/approve", {}, token=vtoken)
    record("P-06", "viewer审批被拒", st == 403, f"status={st}")

    # P-07 admin token 访问用户接口
    st, body, _, _ = req("GET", "/api/auth/me", token=atoken)
    record("P-07", "admin token访问用户接口被拒", st in (401, 403), f"status={st}")

    # P-08 伪造 token
    st, body, _, _ = req("GET", "/api/admin/warranties", token="fake.token.value")
    record("P-08", "伪造token被拒", st == 401, f"status={st}")

    # P-09 已删除保修详情404：先由 owner 删除 rid2（U-21 中 rid2 未被删除，越权删除已被正确拒绝），再验证 admin 访问 404
    st, body, _, _ = req("DELETE", f"/api/auth/my-warranties/{rid2}", token=utoken)
    st2, _, _, _ = req("GET", f"/api/admin/warranties/{rid2}", token=atoken)
    record("P-09", "已删除保修详情404", st == 200 and st2 == 404, f"owner删除={st} admin再查={st2}")

    # =========================================================
    # 管理员端 A-01~A-25
    # =========================================================
    print("\n---- 管理员端 A-01~A-25 ----")

    # A-01 管理员登录（已在前置完成）
    record("A-01", "管理员登录(super/viewer)", atoken is not None and vtoken is not None, "两账号均登录")

    # A-02 错误密码
    st, body, _, _ = req("POST", "/api/admin/login", {"username": "admin", "password": "WrongPass1"}, form=True)
    record("A-02", "管理员错误密码", st == 401, f"status={st}")

    # A-03 管理员登出（用临时 token 验证，不影响后续 admin 主 token）
    tmp_tok = login_admin("admin", "050331Ada")
    st, body, _, _ = req("POST", "/api/admin/logout", token=tmp_tok)
    st2, _, _, _ = req("GET", "/api/admin/warranties", token=tmp_tok)
    record("A-03", "管理员登出+旧token失效", st == 200 and st2 == 401, f"logout={st} 旧token={st2}")

    # A-04 保修列表分页
    st, body, _, dt = req("GET", "/api/admin/warranties?page=1&page_size=5", token=atoken)
    record("A-04", "保修列表分页", st == 200 and isinstance(body, dict) and body.get("total") is not None
           and len(body.get("items", [])) <= 5, f"status={st} total={body.get('total') if isinstance(body, dict) else '?'} 耗时={dt:.0f}ms")

    # A-05 保修搜索（按 SN）
    st, body, _, dt = req("GET", f"/api/admin/warranties?keyword={SN_2}", token=atoken)
    hit = any(it.get("sn_code") == SN_2 for it in body.get("items", [])) if isinstance(body, dict) else False
    record("A-05", "保修搜索(SN)", st == 200 and body.get("total", 0) >= 1 and hit,
           f"status={st} total={body.get('total') if isinstance(body, dict) else '?'} 命中={hit} 耗时={dt:.0f}ms")

    # A-06 保修详情（匿名记录 anon_id）
    st, body, _, _ = req("GET", f"/api/admin/warranties/{anon_id}", token=atoken)
    answers_ok = isinstance(body.get("answers_json"), list) if isinstance(body, dict) else False
    record("A-06", "保修详情", st == 200 and answers_ok, f"status={st} answers_json_is_list={answers_ok}")

    # A-07 管理员登记保修
    ad_answers = {"name": "Admin Reg", "email": f"admreg_{TS}@example.com", "phone": "13500135000",
                  "platform": "Amazon", "product": "001", "sn_code": f"QA-SN-{TS}-ADMIN"}
    st, body, _, _ = req("POST", "/api/admin/warranties", {"answers": ad_answers}, token=atoken)
    ad_rid = body.get("id") if isinstance(body, dict) else None
    record("A-07", "管理员登记保修", st == 201 and ad_rid, f"status={st} id={ad_rid}")

    # A-08 管理员编辑保修（改 phone + answers_json 一致性）
    st, body, _, _ = req("PUT", f"/api/admin/warranties/{ad_rid}",
                         {"phone": "13400134000"}, token=atoken)
    edit_sync = (st == 200 and isinstance(body, dict) and body.get("phone") == "13400134000")
    record("A-08", "管理员编辑保修", edit_sync, f"status={st} phone={body.get('phone') if isinstance(body, dict) else '?'}")

    # A-09 管理员删除保修（删 ad_rid）
    st, body, _, _ = req("DELETE", f"/api/admin/warranties/{ad_rid}", token=atoken)
    record("A-09", "管理员删除保修", st == 200, f"status={st}")

    # A-10 导出 CSV
    st, body, raw, dt = req("GET", "/api/admin/warranties/export?format=csv", token=atoken)
    csv_ok = st == 200 and raw[:3] == b"\xef\xbb\xbf" and b"SN Code" in raw
    record("A-10", "导出CSV", csv_ok, f"status={st} BOM={raw[:3] == b'\xef\xbb\xbf'} 含表头={'SN Code' in str(raw[:500])} 耗时={dt:.0f}ms")

    # A-11 导出 XLSX
    st, body, raw, dt = req("GET", "/api/admin/warranties/export?format=xlsx", token=atoken)
    xlsx_ok = st == 200 and raw[:2] == b"PK"
    record("A-11", "导出XLSX", xlsx_ok, f"status={st} magic=PK({raw[:2] == b'PK'}) 耗时={dt:.0f}ms")

    # A-12 角色列表（含 id）
    st, body, _, _ = req("GET", "/api/admin/roles", token=atoken)
    roles_ok = st == 200 and isinstance(body, list) and all("id" in r for r in body)
    record("A-12", "角色列表含id", roles_ok, f"status={st} 角色数={len(body) if isinstance(body, list) else '?'}")

    # A-13 新建角色 -> pending（不落地）
    st, body, _, _ = req("POST", "/api/admin/roles",
                         {"code": ROLE_NEW, "name": "QA Role", "permissions": ["warranty:read", "form:read"]},
                         token=atoken)
    role_req_id = body.get("id") if isinstance(body, dict) else None
    rows = db_query(f"SELECT COUNT(*) AS c FROM roles WHERE code='{ROLE_NEW}'")
    landed = rows[0]["c"] if rows else -1
    record("A-13", "新建角色->pending", st == 202 and role_req_id and landed == 0,
           f"status={st} req_id={role_req_id} roles表落地数={landed}")

    # A-14 编辑角色 -> pending（选一个既有角色 viewer id）
    viewer_row = db_query("SELECT id FROM roles WHERE code='viewer' LIMIT 1")
    viewer_role_id = viewer_row[0]["id"] if viewer_row else None
    st, body, _, _ = req("PUT", f"/api/admin/roles/{viewer_role_id}",
                         {"description": "qa desc " + TS}, token=atoken)
    record("A-14", "编辑角色->pending", st == 202, f"status={st}")

    # A-15 角色权限编辑 -> pending；系统角色拒绝
    st_sys, body_sys, _, _ = req("PUT", f"/api/admin/roles/{viewer_role_id}/permissions",
                                 {"permissions": ["warranty:read"]}, token=atoken)
    record("A-15", "系统角色权限编辑被拒", st_sys == 400, f"status={st_sys}")

    # A-16 管理员列表
    st, body, _, _ = req("GET", "/api/admin/admins", token=atoken)
    admins_ok = st == 200 and isinstance(body, list) and all(
        "id" in a and "username" in a for a in body)
    record("A-16", "管理员列表", admins_ok, f"status={st} 数量={len(body) if isinstance(body, list) else '?'}")

    # A-17 新建管理员 -> pending（不落地）
    st, body, _, _ = req("POST", "/api/admin/admins",
                         {"username": ADMIN_NEW, "password": ADMIN_NEW_PW, "role_code": "viewer"},
                         token=atoken)
    adm_req_id = body.get("id") if isinstance(body, dict) else None
    rows = db_query(f"SELECT COUNT(*) AS c FROM admin_users WHERE username='{ADMIN_NEW}'")
    landed = rows[0]["c"] if rows else -1
    record("A-17", "新建管理员->pending", st == 202 and adm_req_id and landed == 0,
           f"status={st} req_id={adm_req_id} admin_users落地数={landed}")

    # A-17b 重复提交同用户名 -> 409
    st, body, _, _ = req("POST", "/api/admin/admins",
                         {"username": ADMIN_NEW, "password": ADMIN_NEW_PW, "role_code": "viewer"},
                         token=atoken)
    record("P-10", "重复pending防重", st == 409, f"status={st}")

    # A-19 审批列表
    st, body, _, _ = req("GET", "/api/admin/approval-requests?status=pending", token=atoken)
    pending_list = body if isinstance(body, list) else []
    record("A-19", "审批列表", st == 200 and isinstance(body, list) and len(pending_list) >= 1,
           f"status={st} pending数={len(pending_list)}")

    # A-21 拒绝流程：建一个 role create，然后拒绝
    st, body, _, _ = req("POST", "/api/admin/roles",
                         {"code": f"qa_reject_{TS}", "permissions": []}, token=atoken)
    reject_req_id = body.get("id") if isinstance(body, dict) else None
    st, body, _, _ = req("POST", f"/api/admin/approval-requests/{reject_req_id}/reject",
                         {"note": "qa reject test"}, token=atoken)
    rejected_ok = st == 200 and isinstance(body, dict) and body.get("status") == "rejected"
    record("A-21", "拒绝审批", rejected_ok, f"status={st} status={body.get('status') if isinstance(body, dict) else '?'}")

    # A-20 批准审批（角色 create ROLE_NEW）-> 数据落地
    st, body, _, _ = req("POST", f"/api/admin/approval-requests/{role_req_id}/approve",
                         {"note": "qa approve role"}, token=atoken)
    approved_ok = st == 200 and isinstance(body, dict) and body.get("status") == "approved"
    rows = db_query(f"SELECT COUNT(*) AS c FROM roles WHERE code='{ROLE_NEW}'")
    landed = rows[0]["c"] if rows else -1
    record("A-20", "批准角色审批->落地", approved_ok and landed == 1,
           f"status={st} req_status={body.get('status') if isinstance(body, dict) else '?'} roles落地={landed}")

    # A-20b 批准管理员审批 -> 落地，新管理员可登录
    st, body, _, _ = req("POST", f"/api/admin/approval-requests/{adm_req_id}/approve",
                         {"note": "qa approve admin"}, token=atoken)
    new_admin_tok = login_admin(ADMIN_NEW, ADMIN_NEW_PW)
    record("A-20b", "批准管理员审批->落地可登录", st == 200 and new_admin_tok is not None,
           f"status={st} 新管理员登录={'OK' if new_admin_tok else 'FAIL'}")

    # A-18 编辑管理员 -> pending（目标：本次批准创建的新管理员，避免与历史 pending 冲突）
    # 注：对既有管理员重复提交 update 会触发 409 防重（见 P-10），此处选新管理员验证 202。
    new_admin_row = db_query(f"SELECT id FROM admin_users WHERE username='{ADMIN_NEW}' LIMIT 1")
    new_admin_db_id = new_admin_row[0]["id"] if new_admin_row else None
    st, body, _, _ = req("PUT", f"/api/admin/admins/{new_admin_db_id}", {"enabled": True}, token=atoken)
    record("A-18", "编辑管理员->pending", st == 202 and new_admin_db_id is not None,
           f"status={st} target_id={new_admin_db_id}")

    # A-22 非 super_admin 审批（viewer 已在 P-06 验证）
    # 用新创建的 viewer 管理员审批剩余 pending（qa_pending_<TS> role create）
    st, body, _, _ = req("POST", f"/api/admin/approval-requests/{pending_id}/approve", {}, token=new_admin_tok)
    record("A-22", "非super_admin审批被拒", st == 403, f"status={st}")

    # A-23 审计日志查询
    st, body, _, _ = req("GET", "/api/admin/audit-logs?page=1&page_size=20&action=warranty.submit", token=atoken)
    record("A-23", "审计日志查询", st == 200 and isinstance(body, dict) and body.get("total", 0) >= 1,
           f"status={st} total={body.get('total') if isinstance(body, dict) else '?'}")

    # A-24 公开表单配置
    st, body, _, _ = req("GET", "/api/form")
    keys = {f.get("field_key") for f in body} if isinstance(body, list) else set()
    record("A-24", "公开表单配置", st == 200 and {"name", "email", "phone", "platform", "product", "sn_code"} <= keys,
           f"status={st} fields={sorted(keys)}")

    # A-25 表单字段管理
    st, body, _, _ = req("GET", "/api/admin/form-fields", token=atoken)
    field_list = body if isinstance(body, list) else []
    st_c, body_c, _, _ = req("POST", "/api/admin/form-fields",
                             {"field_key": f"qa_field_{TS}", "label": "QA Field", "field_type": "text",
                              "required": False, "enabled": True, "sort_order": 99},
                             token=atoken)
    new_field_id = body_c.get("id") if isinstance(body_c, dict) else None
    st_u, body_u, _, _ = req("PATCH", f"/api/admin/form-fields/{new_field_id}",
                             {"label": "QA Field Updated"}, token=atoken)
    record("A-25", "表单字段管理(读/建/改)", st == 200 and st_c == 201 and new_field_id and st_u == 200,
           f"list={st} create={st_c} id={new_field_id} patch={st_u}")

    # =========================================================
    # 审计与落地核对（数据库侧）
    # =========================================================
    print("\n---- 审计与落地核对 ----")
    audit_actions = db_query(
        "SELECT action, actor_type, COUNT(*) AS c FROM audit_logs "
        f"WHERE actor_name LIKE '%{TS}%' OR action LIKE 'user.register' OR action='approval.approve.role_create' "
        "GROUP BY action, actor_type ORDER BY c DESC LIMIT 25"
    )
    print("  试运行相关审计记录：")
    for a in audit_actions:
        print(f"    {a['action']}  actor_type={a['actor_type']}  count={a['c']}")

    # =========================================================
    # 汇总
    # =========================================================
    print("\n==== 汇总 ====")
    passed = sum(1 for _, _, r, _ in results if r == "PASS")
    failed = sum(1 for _, _, r, _ in results if r == "FAIL")
    print(f"  总用例: {len(results)}  通过: {passed}  失败: {failed}")
    for case, name, res, detail in results:
        print(f"  [{res}] {case} {name}")

    with open(OUT, "w", encoding="utf-8") as f:
        f.write(f"系统试运行结果  时间戳={TS}  实例={BASE}\n")
        f.write(f"总用例: {len(results)}  通过: {passed}  失败: {failed}\n\n")
        for case, name, res, detail in results:
            f.write(f"[{res}] {case} {name} :: {detail}\n")
    print(f"\n结果已写入: {OUT}")


if __name__ == "__main__":
    main()
