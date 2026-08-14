"""Task 1 (S1/S2) verification: config fail-fast + CORS allowlist.

Runs each scenario in a clean temp CWD (so the real .env is NOT picked up)
with only the given environment variables injected.
"""
import os
import subprocess
import sys
import tempfile

BACKEND = os.path.dirname(os.path.abspath(__file__))
PY = os.path.join(BACKEND, "venv", "Scripts", "python.exe")
if not os.path.exists(PY):
    PY = sys.executable

# NOTE: database.py instantiates `settings = Settings()` at module level, so a
# bad config raises during import and the process exits non-zero. That is
# exactly the fail-fast behaviour uvicorn would hit at startup, so we assert on
# the child process exit code rather than catching the exception in-process.
PROBE = """
from app.database import settings
print("LOADED|secret_len=%d|cors=%s" % (len(settings.secret_key), settings.cors_origins_list))
"""

CASES = [
    ("A. 缺少全部必填项", {}, "BLOCKED"),
    ("B. 缺 SECRET_KEY", {"DATABASE_URL": "mysql+pymysql://u:p@127.0.0.1:3306/db"}, "BLOCKED"),
    ("C. 占位符 SECRET_KEY", {
        "DATABASE_URL": "mysql+pymysql://u:p@127.0.0.1:3306/db",
        "SECRET_KEY": "change-this-secret-key-in-production"}, "BLOCKED"),
    ("D. SECRET_KEY 过短", {
        "DATABASE_URL": "mysql+pymysql://u:p@127.0.0.1:3306/db",
        "SECRET_KEY": "short123"}, "BLOCKED"),
    ("E. DATABASE_URL 非法", {
        "DATABASE_URL": "not-a-url",
        "SECRET_KEY": "abcdefghijklmnopqrstuvwxyz0123456789ABCD"}, "BLOCKED"),
    ("F. 全部合法", {
        "DATABASE_URL": "mysql+pymysql://u:p@127.0.0.1:3306/db",
        "SECRET_KEY": "abcdefghijklmnopqrstuvwxyz0123456789ABCD"}, "LOADED"),
    ("G. 自定义 CORS_ORIGINS", {
        "DATABASE_URL": "mysql+pymysql://u:p@127.0.0.1:3306/db",
        "SECRET_KEY": "abcdefghijklmnopqrstuvwxyz0123456789ABCD",
        "CORS_ORIGINS": "https://a.com, https://b.com"}, "LOADED"),
]

tmp = tempfile.mkdtemp()
passed = failed = 0
for label, extra_env, expect in CASES:
    env = {k: v for k, v in os.environ.items()
           if k.upper() not in ("DATABASE_URL", "SECRET_KEY", "CORS_ORIGINS",
                                "ACCESS_TOKEN_EXPIRE_MINUTES")}
    env["PYTHONPATH"] = BACKEND
    env["PYTHONIOENCODING"] = "utf-8"
    env.update(extra_env)
    out = subprocess.run([PY, "-c", PROBE], cwd=tmp, env=env,
                         capture_output=True, text=True, encoding="utf-8")

    if out.returncode == 0:
        actual = "LOADED"
        detail = (out.stdout or "").strip().splitlines()[-1] if out.stdout.strip() else ""
    else:
        actual = "BLOCKED"
        # Surface the most informative validation line from the traceback.
        err_lines = [l.strip() for l in (out.stderr or "").splitlines() if l.strip()]
        detail = next(
            (l for l in err_lines
             if "Value error" in l or "Field required" in l or "validation error" in l.lower()),
            err_lines[-1] if err_lines else "")

    ok = actual == expect
    passed, failed = (passed + 1, failed) if ok else (passed, failed + 1)
    print(("  [PASS] " if ok else "  [FAIL] ") + label)
    print("         expect=%-7s actual=%-7s exit=%d  %s"
          % (expect, actual, out.returncode, detail[:150]))

print("\n结果: %d passed, %d failed" % (passed, failed))
sys.exit(0 if failed == 0 else 1)
