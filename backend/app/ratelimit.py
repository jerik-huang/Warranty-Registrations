"""In-memory fixed-window rate limiting.

Provides a FastAPI dependency factory `rate_limit(...)` that returns 429 when a
client exceeds the configured request count within a sliding window.

Scope note (U15): this is intentionally simple and per-process. The application
runs as a single uvicorn process, so an in-process counter is sufficient for
basic brute-force / spray / spam protection. For multi-worker or multi-instance
deployments, back this with Redis (atomic INCR + EXPIRE) instead of the dict
below so the limit is shared across workers.

A reverse proxy (nginx) can also enforce limits; this layer is defense-in-depth
that works even when the app is deployed as a standalone single process.
"""

import time
from collections import defaultdict

from fastapi import HTTPException, Request, status

# client -> list of request timestamps (epoch seconds)
_buckets: dict[str, list[float]] = defaultdict(list)


def _client_key(request: Request, key_prefix: str) -> str:
    # Honour the first hop of X-Forwarded-For when behind a trusted proxy.
    client = request.client.host if request.client else "unknown"
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        client = fwd.split(",")[0].strip()
    return f"{key_prefix}:{client}:{request.url.path}"


def _allow(key: str, max_requests: int, window_seconds: int) -> bool:
    now = time.time()
    hits = [t for t in _buckets[key] if now - t < window_seconds]
    if len(hits) >= max_requests:
        _buckets[key] = hits  # keep the window pruned
        return False
    hits.append(now)
    _buckets[key] = hits
    return True


def rate_limit(max_requests: int, window_seconds: int, key_prefix: str = ""):
    """FastAPI dependency factory.

    Usage:
        @router.post("/login", dependencies=[Depends(rate_limit(10, 60, "login"))])
    """

    def dependency(request: Request):
        key = _client_key(request, key_prefix)
        if not _allow(key, max_requests, window_seconds):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please slow down and try again later.",
            )

    return dependency
