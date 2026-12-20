"""Digital (text-layer) PDF extractor: open, decrypt, check for a text layer, parse.

PyMuPDF opens the file and handles encryption; pdfplumber reads the positioned words.
For an encrypted file the decrypted copy is held in memory only. The password is never
logged, echoed or written anywhere.
"""

from __future__ import annotations

import io
import logging
from pathlib import Path

import pdfplumber
import pymupdf

from app.banks.registry import get_parser
from app.config import STATEMENT_MAX_PAGES
from app.errors import ParserError, unreadable
from app.models import ExtractStatementResponse

logger = logging.getLogger("parser.digital_pdf")

#: Below this many extracted characters per page (on average) a PDF is treated as scanned.
MIN_CHARS_PER_PAGE = 40


def extract(
    path: Path,
    *,
    bank_hint: str | None = None,
    password: str | None = None,
) -> ExtractStatementResponse:
    try:
        doc = pymupdf.open(path)
    except Exception as exc:
        raise unreadable(
            logger, "pymupdf_open", "The file could not be read as a PDF.", exc
        ) from exc

    with doc:
        was_encrypted = doc.is_encrypted
        if doc.needs_pass:
            if not password:
                raise ParserError(
                    "PASSWORD_REQUIRED",
                    "This PDF is password-protected. Provide the password and upload again.",
                )
            if not doc.authenticate(password):
                raise ParserError(
                    "PASSWORD_INCORRECT", "The password did not open this PDF. Check it and retry."
                )
        page_count = doc.page_count
        if page_count > STATEMENT_MAX_PAGES:
            raise ParserError(
                "TOO_MANY_PAGES",
                f"This PDF has {page_count} pages; the limit is {STATEMENT_MAX_PAGES}.",
            )
        if page_count == 0:
            raise unreadable(logger, "no_pages", "The PDF has no pages.")

        chars = sum(len(page.get_text().strip()) for page in doc)
        if chars / page_count < MIN_CHARS_PER_PAGE:
            raise ParserError(
                "SCANNED_PDF_UNSUPPORTED",
                "This PDF has no readable text (it looks scanned). Upload the bank's "
                "digital statement instead.",
            )

        # Decrypted copy in memory only, so pdfplumber needs no password handling.
        source: Path | io.BytesIO = path
        if was_encrypted:
            source = io.BytesIO(doc.tobytes(encryption=pymupdf.PDF_ENCRYPT_NONE))

    try:
        pdf = pdfplumber.open(source)
    except Exception as exc:
        raise unreadable(logger, "pdfplumber_open", "The PDF could not be read.", exc) from exc
    with pdf:
        response = get_parser(bank_hint)(pdf)

    if not response.rows:
        raise ParserError(
            "NO_TRANSACTIONS_FOUND", "No transaction table was recognised in this PDF."
        )
    return response
