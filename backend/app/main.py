"""
FastAPI application entry point.

Creates the FastAPI app, configures CORS (allow all origins),
registers the three routers (auth, form_config, warranty), provides a
health-check endpoint, and (when available) serves the built frontend
from ../frontend/dist so the whole system can run as a single process
without Nginx.

Fixes:
- Added mimetypes.add_type for .js/.css (Windows may map .js to text/plain)
- Check index.html existence before serving
"""

import mimetypes
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.routers import auth, form_config, warranty

# Fix MIME types for .js and .css files on Windows
# (Windows registry sometimes maps .js to text/plain instead of application/javascript)
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("text/javascript", ".mjs")

app = FastAPI(
    title="Warranty Registration System API",
    description="A warranty registration system with dynamic form configuration.",
    version="1.0.0",
)

# CORS - allow all origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers
app.include_router(auth.router)
app.include_router(form_config.router)
app.include_router(warranty.router)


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
