"""
Production logging configuration for the Warranty Registration backend.

Features
--------
* Size-based log rotation via ``RotatingFileHandler`` (a single log file that
  rolls over at a configurable size, keeping a bounded number of backups) so
  disk usage stays bounded in production instead of growing forever.
* A console handler for container / systemd journal collectors.
* Optional Sentry error monitoring: initialised **only** when ``SENTRY_DSN`` is
  set, so the ``sentry-sdk`` dependency is never required unless you opt in.

How it is wired (this project)
-------------------------------
``app.main`` calls ``configure_logging()`` from the FastAPI **lifespan** startup
hook. This runs *after* uvicorn has installed its own default logging, so our
``RotatingFileHandler`` (and the routed ``uvicorn.*`` loggers) take effect and
are not overwritten. Sentry (if ``SENTRY_DSN`` is set) is bootstrapped at
import time, before the app object is created.

NOTE: with the pinned uvicorn version, ``--log-config`` uses
``logging.config.fileConfig`` (INI only) and does **not** accept this ``.py``
dictConfig module. Do **not** pass ``--log-config`` for logging — it is handled
automatically at app startup.

Environment variables
----------------------
* ``LOGS_DIR``                  directory for the log file (default ``logs``)
* ``LOG_FILE_NAME``             log file name (default ``app.log``)
* ``LOG_MAX_BYTES``             rotate after this many bytes (default 10_000_000)
* ``LOG_BACKUP_COUNT``          number of rotated files to keep (default 10)
* ``LOG_LEVEL``                 root log level (default ``INFO``)
* ``SENTRY_DSN``                if set, enable Sentry error tracking
* ``SENTRY_TRACES_SAMPLE_RATE`` performance tracing rate (default 0.0)
* ``ENVIRONMENT``               reported to Sentry as the environment
* ``APP_RELEASE``               reported to Sentry as the release version
"""
from __future__ import annotations

import logging
import os
from logging.config import dictConfig

from dotenv import load_dotenv

# Make sure .env is loaded before we read SENTRY_DSN / log tunables.
load_dotenv()

# ---- Tunables (env-overridable) --------------------------------------------
LOGS_DIR = os.getenv("LOGS_DIR", "logs")
LOG_FILE_NAME = os.getenv("LOG_FILE_NAME", "app.log")
LOG_FILE = os.path.join(LOGS_DIR, LOG_FILE_NAME)
LOG_MAX_BYTES = int(os.getenv("LOG_MAX_BYTES", "10000000"))  # 10 MB
LOG_BACKUP_COUNT = int(os.getenv("LOG_BACKUP_COUNT", "10"))
LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO").upper()

VERBOSE_FORMAT = "%(asctime)s %(levelname)-8s [%(name)s:%(lineno)d] %(message)s"
SIMPLE_FORMAT = "%(asctime)s %(levelname)-8s %(message)s"


def _build_logging_config() -> dict:
    os.makedirs(LOGS_DIR, exist_ok=True)
    return {
        "version": 1,
        "disable_existing_loggers": False,
        "formatters": {
            "verbose": {"format": VERBOSE_FORMAT},
            "simple": {"format": SIMPLE_FORMAT},
        },
        "handlers": {
            "console": {
                "class": "logging.StreamHandler",
                "formatter": "simple",
                "level": LOG_LEVEL,
            },
            "file": {
                "class": "logging.handlers.RotatingFileHandler",
                "formatter": "verbose",
                "filename": LOG_FILE,
                "maxBytes": LOG_MAX_BYTES,
                "backupCount": LOG_BACKUP_COUNT,
                "encoding": "utf-8",
            },
        },
        "root": {
            "handlers": ["console", "file"],
            "level": LOG_LEVEL,
        },
        "loggers": {
            # Route uvicorn's own loggers through our rotating handler too,
            # otherwise access/error logs would bypass rotation.
            "uvicorn": {
                "handlers": ["console", "file"],
                "level": LOG_LEVEL,
                "propagate": False,
            },
            "uvicorn.access": {
                "handlers": ["console", "file"],
                "level": LOG_LEVEL,
                "propagate": False,
            },
            "uvicorn.error": {
                "handlers": ["console", "file"],
                "level": LOG_LEVEL,
                "propagate": False,
            },
        },
    }


# Picked up by `uvicorn --log-config backend/app/logging_config.py`.
LOGGING_CONFIG = _build_logging_config()

_SENTRY_INITIALIZED = False


def _init_sentry() -> None:
    """Initialise Sentry only when SENTRY_DSN is provided (idempotent)."""
    global _SENTRY_INITIALIZED
    if _SENTRY_INITIALIZED:
        return

    dsn = os.getenv("SENTRY_DSN")
    if not dsn:
        # Nothing to do; mark done so we don't retry on every call.
        _SENTRY_INITIALIZED = True
        return

    try:
        import sentry_sdk
        from sentry_sdk.integrations.fastapi import FastApiIntegration
        from sentry_sdk.integrations.starlette import StarletteIntegration
    except ImportError:
        logging.getLogger(__name__).warning(
            "SENTRY_DSN is set but 'sentry-sdk' is not installed; "
            "Sentry error monitoring is disabled. Install it with "
            "`pip install sentry-sdk` to enable."
        )
        _SENTRY_INITIALIZED = True
        return

    sentry_sdk.init(
        dsn=dsn,
        environment=os.getenv("ENVIRONMENT", "production"),
        release=os.getenv("APP_RELEASE"),
        send_default_pii=False,
        traces_sample_rate=float(os.getenv("SENTRY_TRACES_SAMPLE_RATE", "0.0")),
        integrations=[FastApiIntegration(), StarletteIntegration()],
    )
    _SENTRY_INITIALIZED = True
    logging.getLogger(__name__).info("Sentry error monitoring enabled")


def configure_logging() -> None:
    """Apply the logging configuration (rotation + console) and Sentry."""
    dictConfig(LOGGING_CONFIG)
    _init_sentry()
    logging.getLogger(__name__).info(
        "Logging initialised: file=%s (rotate at %d bytes, keep %d backups), level=%s",
        LOG_FILE,
        LOG_MAX_BYTES,
        LOG_BACKUP_COUNT,
        LOG_LEVEL,
    )


# Boot Sentry when uvicorn loads this module via `--log-config`.
# (configure_logging() calls _init_sentry again, but it is idempotent.)
_init_sentry()
