"""
保修注册系统 - 404 诊断脚本
在客户机器上运行（需在 backend 目录、venv 已激活）：

    python diagnose.py

或指定路径：

    python diagnose.py C:\\Users\\jerik\\Desktop\\warranty_registration
"""

import sys
import os
from pathlib import Path

print("=" * 60)
print("保修注册系统 - 404 诊断")
print("=" * 60)

# --- 1. Python 版本 ---
print(f"\n[1] Python 版本: {sys.version}")
print(f"    Python 路径: {sys.executable}")

# --- 2. 确定 项目根目录 ---
if len(sys.argv) > 1:
    project_root = Path(sys.argv[1]).resolve()
else:
    # 默认为当前 backend 目录的上级
    project_root = Path.cwd().parent

print(f"\n[2] 项目根目录: {project_root}")

# --- 3. 检查目录结构 ---
backend_dir = project_root / "backend"
frontend_dir = project_root / "frontend"
dist_dir = frontend_dir / "dist"
index_html = dist_dir / "index.html"
assets_dir = dist_dir / "assets"

print(f"\n[3] 目录结构检查:")
paths = [
    ("backend/", backend_dir),
    ("frontend/", frontend_dir),
    ("frontend/dist/", dist_dir),
    ("frontend/dist/index.html", index_html),
    ("frontend/dist/assets/", assets_dir),
]
for name, p in paths:
    exists = p.exists()
    is_dir = p.is_dir() if exists else False
    is_file = p.is_file() if exists else False
    if exists:
        kind = "目录" if is_dir else ("文件" if is_file else "其他")
        size = f"{p.stat().st_size} bytes" if is_file else ""
        print(f"    {'✓' if exists else '✗'} {name:40s} -> {kind} {size}")
    else:
        print(f"    ✗ {name:40s} -> 不存在!")

# --- 4. 列出 dist 目录内容 ---
print(f"\n[4] dist 目录内容:")
if dist_dir.is_dir():
    for item in sorted(dist_dir.rglob("*")):
        rel = item.relative_to(dist_dir)
        kind = "目录" if item.is_dir() else "文件"
        size = f" ({item.stat().st_size} bytes)" if item.is_file() else ""
        print(f"    {kind}: {rel}{size}")
    if not list(dist_dir.rglob("*")):
        print("    (目录为空!)")
else:
    print("    dist 目录不存在!")

# --- 5. 检查 main.py 的 SPA 路由代码 ---
main_py = backend_dir / "app" / "main.py"
print(f"\n[5] main.py SPA 路由检查:")
print(f"    文件路径: {main_py}")
print(f"    文件存在: {main_py.is_file()}")

if main_py.is_file():
    content = main_py.read_text(encoding="utf-8")
    has_spa = "spa_fallback" in content or "full_path" in content
    has_dist_check = "_DIST_DIR" in content
    has_index_check = "_INDEX_HTML" in content or 'index.html' in content
    print(f"    包含 SPA fallback 路由: {'✓' if has_spa else '✗ 没有!'}")
    print(f"    包含 dist 路径检查:     {'✓' if has_dist_check else '✗'}")
    print(f"    包含 index.html 检查:   {'✓' if has_index_check else '✗'}")

    # 检查 main.py 的实际路径计算结果
    if has_dist_check:
        # 模拟 main.py 的路径计算
        computed_dist = main_py.resolve().parent.parent.parent / "frontend" / "dist"
        print(f"    计算出的 dist 路径: {computed_dist}")
        print(f"    路径匹配实际路径: {'✓' if computed_dist == dist_dir.resolve() else '✗ 不匹配!'}")
        print(f"      计算: {computed_dist}")
        print(f"      实际: {dist_dir.resolve()}")

# --- 6. 检查已安装的包版本 ---
print(f"\n[6] 已安装包版本:")
packages = ["fastapi", "starlette", "uvicorn", "sqlalchemy", "pydantic"]
for pkg in packages:
    try:
        mod = __import__(pkg)
        version = getattr(mod, "__version__", "未知")
        print(f"    {pkg:15s} -> {version}")
    except ImportError:
        print(f"    {pkg:15s} -> 未安装!")

# --- 7. 尝试用 TestClient 测试路由 ---
print(f"\n[7] 路由测试 (使用 TestClient):")
try:
    sys.path.insert(0, str(backend_dir))
    os.chdir(backend_dir)

    from app.main import app, _DIST_DIR
    print(f"    app 导入成功, _DIST_DIR = {_DIST_DIR}")
    print(f"    _DIST_DIR.is_dir() = {_DIST_DIR.is_dir()}")

    index_path = _DIST_DIR / "index.html"
    print(f"    index.html.is_file() = {index_path.is_file()}")

    # 列出 app 的所有路由
    print(f"\n    已注册路由:")
    for route in app.routes:
        if hasattr(route, 'path'):
            methods = getattr(route, 'methods', set())
            method_str = ",".join(sorted(methods)) if methods else "MOUNT"
            print(f"      {method_str:10s} {route.path}")
        elif hasattr(route, 'path'):
            print(f"      MOUNT      {route.path}")

    # 用 TestClient 测试
    try:
        from fastapi.testclient import TestClient
        client = TestClient(app)

        test_paths = ["/", "/warranty", "/api/health"]
        for path in test_paths:
            resp = client.get(path)
            body = resp.text[:100].replace('\n', ' ') if resp.text else "(empty)"
            print(f"\n    GET {path}")
            print(f"      状态码: {resp.status_code}")
            print(f"      内容:   {body}")
    except ImportError:
        print("    TestClient 不可用 (缺少 httpx)，跳过路由测试")
        print("    可运行: pip install httpx 然后重新运行此脚本")

except Exception as e:
    print(f"    导入错误: {e}")
    import traceback
    traceback.print_exc()

print("\n" + "=" * 60)
print("诊断完成 - 请将以上输出发给开发人员")
print("=" * 60)
