"""HTTP routes: /health and the two versioned extract endpoints.

This is the entire API surface of the service, on purpose (HANDOFF §6.4:
"Two endpoints. That is the entire API surface — resist adding more.").
Nothing here decides what a row means, matches a party, or writes anywhere;
it validates the request shape and hands off: statements to `app/pipeline.py`
(real extraction, T-0401), receipts to `app/receipts/service.py` (T-1502). This module
gains no knowledge of the rest of the system.

TODO(rbac): none of these routes carry a permission check — Phase 2 does
not apply here, since this service is never reached directly by a user; it
is only ever called from a Node BullMQ worker (HANDOFF §6.4). Left as a
marker per T-0101 so any future audit of "routes without a permission
check" can find this file and confirm that's intentional.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Header

from app.gstr2b.service import extract_gstr2b as run_gstr2b_pipeline
from app.models import (
    ExtractGstr2bRequest,
    ExtractGstr2bResponse,
    ExtractReceiptRequest,
    ExtractReceiptResponse,
    ExtractStatementRequest,
    ExtractStatementResponse,
    ParserHealthResponse,
)
from app.ocr import engine_name
from app.pipeline import extract_statement as run_statement_pipeline
from app.receipts.service import extract_receipt as run_receipt_pipeline

router = APIRouter()

_SERVICE_VERSION = "0.1.0"
_CONTRACT_VERSION = "v1"


def _correlation_id(x_request_id: str | None) -> str:
    """An opaque id for log correlation only — never business context.

    Falls back to a locally generated id when the caller doesn't send one,
    so every request is still traceable in this service's own logs.
    """
    return x_request_id or f"local-{uuid.uuid4()}"


@router.get("/health", response_model=ParserHealthResponse, response_model_by_alias=True)
def health() -> ParserHealthResponse:
    return ParserHealthResponse(
        status="ok",
        version=_SERVICE_VERSION,
        contract=_CONTRACT_VERSION,
        ocr_engine=engine_name(),
    )


@router.post(
    "/v1/extract/statement",
    response_model=ExtractStatementResponse,
    response_model_by_alias=True,
)
def extract_statement(
    request: ExtractStatementRequest,
    x_request_id: str | None = Header(default=None),
) -> ExtractStatementResponse:
    return run_statement_pipeline(request, _correlation_id(x_request_id))


@router.post(
    "/v1/extract/receipt",
    response_model=ExtractReceiptResponse,
    response_model_by_alias=True,
)
def extract_receipt(
    request: ExtractReceiptRequest,
    x_request_id: str | None = Header(default=None),
) -> ExtractReceiptResponse:
    return run_receipt_pipeline(request, _correlation_id(x_request_id))


@router.post(
    "/v1/extract/gstr2b",
    response_model=ExtractGstr2bResponse,
    response_model_by_alias=True,
)
def extract_gstr2b(
    request: ExtractGstr2bRequest,
    x_request_id: str | None = Header(default=None),
) -> ExtractGstr2bResponse:
    return run_gstr2b_pipeline(request, _correlation_id(x_request_id))
