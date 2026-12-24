"""The statement extraction pipeline behind `POST /v1/extract/statement`.

Order of checks: path resolution, file-type routing, then the type's extractor. Every
failure is a `ParserError` with a contract code. Stateless: reads one file, returns rows.
"""

from __future__ import annotations

import logging
import time

from app.errors import ParserError
from app.extractors import digital_pdf, spreadsheet
from app.models import ExtractStatementRequest, ExtractStatementResponse
from app.storage import resolve_storage_path

logger = logging.getLogger("parser.pipeline")


def extract_statement(
    request: ExtractStatementRequest, correlation_id: str
) -> ExtractStatementResponse:
    started = time.monotonic()
    file_type = request.file_type
    try:
        if request.file_path is None:
            raise ParserError(
                "UNSUPPORTED_FILE_TYPE",
                "fileUrl is not supported; send a filePath inside file storage.",
            )
        path = resolve_storage_path(request.file_path)

        if file_type == "pdf":
            response = digital_pdf.extract(
                path, bank_hint=request.bank_hint, password=request.password
            )
        elif file_type in ("xlsx", "xls", "csv"):
            response = spreadsheet.extract(path, file_type, column_mapping=request.column_mapping)
        else:
            raise ParserError(
                "UNSUPPORTED_FILE_TYPE",
                f"File type '{file_type}' is not supported for statements yet.",
            )
    except ParserError as exc:
        # Never log the request body: it can carry the PDF password.
        logger.info(
            "extract_statement failed correlation_id=%s file_type=%s code=%s elapsed_ms=%d",
            correlation_id,
            file_type,
            exc.code,
            int((time.monotonic() - started) * 1000),
        )
        raise

    logger.info(
        "extract_statement ok correlation_id=%s file_type=%s page_count=%d row_count=%d "
        "elapsed_ms=%d",
        correlation_id,
        file_type,
        response.meta.page_count,
        len(response.rows),
        int((time.monotonic() - started) * 1000),
    )
    return response
