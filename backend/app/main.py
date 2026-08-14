"""
FastAPI application entry point.

Creates the FastAPI app, configures CORS (explicit allowlist),
registers the three routers (auth, form_config, warranty), provides a
health-check endpoint, and (when available) serves the built frontend
from ../frontend/dist so the whole system can run as a single process
without Nginx.

Fixes:
- Added mimetypes.add_type for .js/.css (Windows may map .js to text/plain)
- Check index.html existence before serving
"""

import mimetypes
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.datastructures import Headers

from app.database import settings, Base, engine
from app.logging_config import configure_logging
from app.routers import (
    auth,
    form_config,
    warranty,
    audit,
    roles,
    user_auth,
    user_warranty,
    admin_users,
    approvals,
)

# Fix MIME types for .js and .css files on Windows
# (Windows registry sometimes maps .js to text/plain instead of application/javascript)
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("text/javascript", ".mjs")

# Logging (rotation + optional Sentry) is applied inside the lifespan startup
# hook (below). Doing it there — *after* uvicorn has installed its own default
# logging — ensures our RotatingFileHandler wins for uvicorn's access/error
# loggers too, instead of being overwritten by uvicorn's defaults.
@asynccontextmanager
async def lifespan(app: FastAPI):
    configure_logging()
    yield

app = FastAPI(
    lifespan=lifespan,
    title="Warranty Registration System API",
    description="A warranty registration system with dynamic form configuration.",
    version="1.0.0",
)

# CORS (S2) - explicit allowlist. A wildcard origin ("*") is incompatible with
# allow_credentials=True and would be silently rejected by browsers; use the
# configured allowlist instead (see Settings.cors_origins / env CORS_ORIGINS).
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Real client IP / scheme behind a trusted reverse proxy
# ---------------------------------------------------------------------------
# NOTE: Starlette 1.x removed its built-in `ProxyHeadersMiddleware`, and uvicorn's
# `--proxy-headers` is easy to forget at startup. We re-implement the equivalent
# here so the real client IP and scheme are always correct (rate-limiting and
# audit-IP logging depend on them), independent of how the process is launched.
#
# Security: forwarded headers (X-Forwarded-For / -Proto / -Host) are only honoured
# when the *direct* connection comes from a trusted proxy host. In the recommended
# deployment nginx terminates TLS on 127.0.0.1 and proxies to uvicorn on
# 127.0.0.1, so 127.0.0.1 / ::1 are the trusted hosts. If you proxy from another
# host, extend TRUSTED_PROXY_HOSTS accordingly.
TRUSTED_PROXY_HOSTS = {"127.0.0.1", "::1"}


class ProxyHeadersMiddleware:
    """Restore the real client IP and scheme from trusted proxy headers."""

    def __init__(self, app, trusted_hosts=None):
        self.app = app
        self.trusted_hosts = set(trusted_hosts) if trusted_hosts else None

    async def __call__(self, scope, receive, send):
        if scope["type"] in ("http", "websocket"):
            client = scope.get("client")
            client_host = client[0] if client else None
            trusted = (self.trusted_hosts is None) or (client_host in self.trusted_hosts)
            if trusted:
                headers = Headers(scope=scope)
                fwd = headers.get("x-forwarded-for")
                if fwd:
                    real_ip = fwd.split(",")[0].strip()
                    port = client[1] if client else 0
                    scope["client"] = (real_ip, port)
                proto = headers.get("x-forwarded-proto")
                if proto:
                    scope["scheme"] = proto.split(",")[0].strip()
        await self.app(scope, receive, send)


# Registered last -> outermost -> runs first, so downstream code (CORS, routers,
# rate-limit, audit) sees the corrected client/scheme.
app.add_middleware(ProxyHeadersMiddleware, trusted_hosts=TRUSTED_PROXY_HOSTS)

# Register routers
app.include_router(auth.router)
app.include_router(form_config.router)
app.include_router(warranty.router)
app.include_router(audit.router)
app.include_router(roles.router)
app.include_router(user_auth.router)
app.include_router(user_warranty.router)
app.include_router(admin_users.router)
app.include_router(approvals.router)

# Ensure all tables exist (idempotent). Creates any tables added after the
# initial seed run — e.g. approval_requests introduced for the role/permission
# and admin-management approval workflow.
Base.metadata.create_all(bind=engine)


@app.get("/api/health", summary="Health check")
def health_check():
    """Health-check endpoint returning a simple status response."""
    return {"status": "ok", "message": "Warranty Registration System API"}


# ---------------------------------------------------------------------------
# Serve the built frontend (frontend/dist) when it exists.
# This allows an all-in-one deployment (single process, single port)
# without requiring Nginx. If dist is absent, only the API is served.
# ---------------------------------------------------------------------------

_DIST_DIR = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
_INDEX_HTML = _DIST_DIR / "index.html"

if _DIST_DIR.is_dir() and _INDEX_HTML.is_file():
    print(f"[main] Serving frontend static files from: {_DIST_DIR}")
    _assets_dir = _DIST_DIR / "assets"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=_assets_dir), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa_fallback(full_path: str):
        """
        SPA fallback: serve the requested static file when it exists
        inside dist, otherwise return index.html so that client-side
        routes (e.g. /warranty, /admin/login) work on refresh.
        """
        if full_path:
            candidate = (_DIST_DIR / full_path).resolve()
            if (
                candidate.is_file()
                and candidate.is_relative_to(_DIST_DIR.resolve())
            ):
                # Determine correct media type
                media_type, _ = mimetypes.guess_type(str(candidate))
                return FileResponse(candidate, media_type=media_type)
        return FileResponse(_INDEX_HTML, media_type="text/html")
else:
    _reason = (
        f"index.html not found inside {_DIST_DIR}"
        if _DIST_DIR.is_dir()
        else f"frontend/dist not found at {_DIST_DIR}"
    )
    print(
        f"[main] WARNING: {_reason} - only the API will be served.\n"
        "       To fix: copy the built frontend (frontend/dist from the\n"
        "       delivery package) to the sibling directory of backend/,\n"
        "       then restart the server."
    )
