"""
精准诊断 - 找出业务路由缺失的根因
在客户机器上运行（backend 目录、venv 已激活）：

    python diagnose2.py
"""

import sys
import os
from pathlib import Path
import importlib

print("=" * 60)
print("精准诊断 - 业务路由缺失排查")
print("=" * 60)

# --- 1. 检查所有 .py 文件是否非空 ---
print("\n[1] app 目录下所有 .py 文件检查:")
app_dir = Path("app")
if not app_dir.is_dir():
    print("    app 目录不存在!")
    sys.exit(1)

for py_file in sorted(app_dir.rglob("*.py")):
    size = py_file.stat().st_size
    status = "OK" if size > 10 else "空文件!"
    print(f"    {status:8s} {size:6d} bytes  {py_file}")

# --- 2. 检查 main.py 是否包含 router 导入 ---
print("\n[2] main.py 关键代码检查:")
main_content = (app_dir / "main.py").read_text(encoding="utf-8")

checks = [
    ("from app.routers import", "导入路由模块"),
    ("app.include_router(auth.router)", "注册 auth 路由"),
    ("app.include_router(form_config.router)", "注册 form_config 路由"),
    ("app.include_router(warranty.router)", "注册 warranty 路由"),
    ("spa_fallback", "SPA 回退路由"),
    ("_DIST_DIR", "前端目录配置"),
]
for pattern, desc in checks:
    found = pattern in main_content
    print(f"    {'YES' if found else 'NO ':3s}  {desc:25s}  '{pattern}'")

# --- 3. 逐个导入路由模块，检查是否有路由 ---
print("\n[3] 路由模块逐个检查:")
for module_name in ["app.routers.auth", "app.routers.form_config", "app.routers.warranty"]:
    try:
        mod = importlib.import_module(module_name)
        router = getattr(mod, "router", None)
        if router is None:
            print(f"    FAIL  {module_name} - 没有 router 对象!")
        else:
            route_count = len(router.routes)
            paths = [r.path for r in router.routes if hasattr(r, "path")]
            print(f"    OK    {module_name} - {route_count} 个路由: {paths}")
    except Exception as e:
        print(f"    FAIL  {module_name} - 导入错误: {e}")

# --- 4. 检查 __pycache__ ---
print("\n[4] __pycache__ 检查:")
for cache_dir in app_dir.rglob("__pycache__"):
    pyc_files = list(cache_dir.glob("*.pyc"))
    print(f"    {cache_dir} - {len(pyc_files)} 个 .pyc 文件")
    for pyc in pyc_files[:5]:
        print(f"        {pyc.name}")

# --- 5. 导入 app 并列出所有路由 ---
print("\n[5] 最终 app 路由列表:")
try:
    from app.main import app
    print(f"    总路由数: {len(app.routes)}")
    for route in app.routes:
        if hasattr(route, "path"):
            methods = getattr(route, "methods", set())
            method_str = ",".join(sorted(methods)) if methods else "MOUNT"
            print(f"    {method_str:10s} {route.path}")
except Exception as e:
    print(f"    导入失败: {e}")
    import traceback
    traceback.print_exc()

# --- 6. 测试运行中的服务器 ---
print("\n[6] 测试运行中的服务器 (通过 HTTP):")
import urllib.request
import urllib.error

for path in ["/api/health", "/openapi.json", "/", "/warranty"]:
    url = f"http://127.0.0.1:8000{path}"
    try:
        resp = urllib.request.urlopen(url, timeout=5)
        body = resp.read(200).decode("utf-8", errors="replace")
        print(f"    {resp.status}  GET {path}")
        print(f"         body: {body[:150]}")
    except urllib.error.HTTPError as e:
        body = e.read(200).decode("utf-8", errors="replace")
        print(f"    {e.code}  GET {path}  (HTTPError)")
        print(f"         body: {body[:150]}")
    except Exception as e:
        print(f"    ERR  GET {path}  - {e}")

print("\n" + "=" * 60)
print("诊断完成")
print("=" * 60)
