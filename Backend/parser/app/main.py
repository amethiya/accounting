"""FastAPI application entrypoint.

Boots the parser service: validated config, structured-enough logging, and
the route table from routes.py. CORS is deliberately not configured — this
service is only ever called server-to-server from a Node BullMQ worker,
never from a browser (HANDOFF §6.4) — so there is no cross-origin surface
to open.

Run with: `uv run uvicorn app.main:app --reload --port 8100` (see README.md).
"""

from __future__ import annotations

import logging
import sys

from fastapi import FastAPI

from app.config import get_settings
from app.errors import register_error_handlers
from app.routes import router

__version__ = "0.1.0"


def _configure_logging(level: str) -> None:
    """Plain structured-enough logging for local dev.

    Every line carries a timestamp, level and logger name; request-handling
    log lines additionally carry the caller's X-Request-Id as a
    correlation id (see routes.py) so a failure can be traced back to the
    calling Node job without this service ever knowing what that job means.
    """
    logging.basicConfig(
        stream=sys.stdout,
        level=level,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )


def create_app() -> FastAPI:
    settings = get_settings()
    _configure_logging(settings.log_level)

    app = FastAPI(
        title="Vitta - Finance Parser Service",
        version=__version__,
    )
    register_error_handlers(app)
    app.include_router(router)
    return app


app = create_app()
