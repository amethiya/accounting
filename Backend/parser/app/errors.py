"""Typed parser errors and the exception handlers that turn them into HTTP responses.

`ParserError` -> 422 `{error:{code,message,details?}}` ("this file cannot be extracted").
Request-validation failures -> 400 `INVALID_REQUEST` in the same envelope ("your request
was malformed"), replacing FastAPI's default 422 `{detail:[...]}` body, so Node can tell
the two apart.

Neither response ever echoes request input: the PDF password must never be returned.
"""

from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.models import (
    ColumnMappingDetails,
    ParserErrorBody,
    ParserErrorCode,
    ParserErrorResponse,
)


def unreadable(
    logger: logging.Logger, stage: str, message: str, exc: BaseException | None = None
) -> ParserError:
    """Build an UNREADABLE_FILE error and log which stage failed and the exception CLASS.

    Never logs the exception message (it can quote file content) or any request value.
    """
    logger.warning(
        "unreadable_file stage=%s exception=%s",
        stage,
        type(exc).__name__ if exc is not None else "none",
    )
    return ParserError("UNREADABLE_FILE", message)


class ParserError(Exception):
    """A file that cannot be extracted, with a contract error code."""

    def __init__(
        self,
        code: ParserErrorCode,
        message: str,
        details: ColumnMappingDetails | None = None,
    ) -> None:
        super().__init__(message)
        self.code: ParserErrorCode = code
        self.message = message
        self.details = details


def _envelope(
    status: int,
    code: ParserErrorCode,
    message: str,
    details: ColumnMappingDetails | None = None,
) -> JSONResponse:
    extra = {} if details is None else {"details": details}
    body = ParserErrorResponse(error=ParserErrorBody(code=code, message=message, **extra))
    return JSONResponse(status_code=status, content=body.model_dump(mode="json", by_alias=True))


async def _parser_error_handler(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, ParserError)
    return _envelope(422, exc.code, exc.message, exc.details)


async def _validation_error_handler(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)
    # Location and message only. `input` is deliberately dropped (it may hold the password).
    parts: list[str] = []
    for err in exc.errors()[:5]:
        loc = ".".join(str(p) for p in err.get("loc", ()) if p != "body")
        msg = str(err.get("msg", "invalid")).removeprefix("Value error, ")
        parts.append(f"{loc}: {msg}" if loc else msg)
    return _envelope(400, "INVALID_REQUEST", "; ".join(parts) or "Malformed request.")


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(ParserError, _parser_error_handler)
    app.add_exception_handler(RequestValidationError, _validation_error_handler)
