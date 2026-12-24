"""The receipt pipeline behind `POST /v1/extract/receipt` (T-1502 D2, D6, D8).

Order: storage path, file type routing, text sources (text layer or OCR), field extraction.
Stateless. Logs carry correlation id, file type, page count, engine, timings and
field-found booleans, never the extracted text or amounts.
"""

from __future__ import annotations

import logging
import time
from pathlib import Path

import pymupdf
from PIL import Image

from app import ocr, preprocess
from app.config import RECEIPT_MAX_PAGES, RECEIPT_READ_PAGES
from app.errors import ParserError, unreadable
from app.models import (
    ExtractReceiptRequest,
    ExtractReceiptResponse,
    GstinReading,
    ReceiptFieldConfidence,
)
from app.ocr import OcrWord, assemble_lines
from app.receipts.fields import Extracted, Line, extract_fields
from app.storage import resolve_storage_path

logger = logging.getLogger("parser.receipts")

MIN_TEXT_LAYER_CHARS = 40
PDF_OCR_DPI = 200
_OCR_UNAVAILABLE = "Text in this file must be read by OCR, and no OCR engine is available."


def _ocr_image(img: Image.Image, page: int) -> list[Line]:
    engine = ocr.get_engine()
    if engine is None:
        raise ParserError("OCR_UNAVAILABLE", _OCR_UNAVAILABLE)
    gray = preprocess.prepare(img, binarise=engine.wants_binarised)
    try:
        lines = engine.read(gray)
    except Exception as exc:
        raise unreadable(logger, "ocr_read", "The image could not be read by OCR.", exc) from exc
    return [Line(ln.text, ln.confidence, page) for ln in lines]


def _pdf_lines(path: Path, warnings: list[str]) -> tuple[list[Line], int, bool]:
    try:
        doc = pymupdf.open(path)
    except Exception as exc:
        raise unreadable(
            logger, "pymupdf_open", "The file could not be read as a PDF.", exc
        ) from exc
    with doc:
        if doc.needs_pass:
            raise ParserError(
                "PASSWORD_REQUIRED", "This PDF is password-protected and cannot be read."
            )
        page_count = doc.page_count
        if page_count == 0:
            raise unreadable(logger, "no_pages", "The PDF has no pages.")
        if page_count > RECEIPT_MAX_PAGES:
            raise ParserError(
                "TOO_MANY_PAGES",
                f"This PDF has {page_count} pages; the limit for a receipt is {RECEIPT_MAX_PAGES}.",
            )
        if page_count > RECEIPT_READ_PAGES:
            warnings.append("RECEIPT_PAGES_TRUNCATED")
        lines: list[Line] = []
        ocr_used = False
        try:
            for n in range(min(page_count, RECEIPT_READ_PAGES)):
                page = doc[n]
                words = page.get_text("words")
                chars = sum(len(w[4].replace(" ", "")) for w in words)
                if chars >= MIN_TEXT_LAYER_CHARS:
                    frags = [OcrWord(w[4], 1.0, (w[0], w[1], w[2], w[3])) for w in words]
                    lines += [Line(x.text, 1.0, n + 1) for x in assemble_lines(frags)]
                else:
                    pix = page.get_pixmap(dpi=PDF_OCR_DPI, alpha=False)
                    img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
                    lines += _ocr_image(img, n + 1)
                    ocr_used = True
        except ParserError:
            raise
        except Exception as exc:
            raise unreadable(logger, "pdf_read", "The PDF could not be read.", exc) from exc
    return lines, page_count, ocr_used


def _build_response(
    out: Extracted, page_count: int, ocr_used: bool, warnings: list[str]
) -> ExtractReceiptResponse:
    def conf(f: object) -> float | None:
        return getattr(f, "confidence", None)

    def val(f: object) -> str | None:
        return getattr(f, "value", None)

    return ExtractReceiptResponse(
        vendor=val(out.vendor),
        date=val(out.date),
        total=val(out.total),
        tax_amount=val(out.tax_amount),
        tax_rate=out.tax_rate,
        invoice_number=val(out.invoice_number),
        confidence=out.confidence,
        warnings=warnings + out.warnings,
        gstins=[GstinReading(value=g.value, checksum_valid=g.checksum_valid) for g in out.gstins],
        subtotal=val(out.subtotal),
        cgst=out.cgst,
        sgst=out.sgst,
        igst=out.igst,
        cess=out.cess,
        field_confidence=ReceiptFieldConfidence(
            vendor=conf(out.vendor),
            date=conf(out.date),
            total=conf(out.total),
            tax_amount=conf(out.tax_amount),
            invoice_number=conf(out.invoice_number),
            subtotal=conf(out.subtotal),
        ),
        page_count=page_count,
        ocr_used=ocr_used,
    )


def extract_receipt(request: ExtractReceiptRequest, correlation_id: str) -> ExtractReceiptResponse:
    started = time.monotonic()
    file_type = request.file_type
    try:
        if request.file_path is None or file_type not in ("pdf", "image"):
            raise ParserError(
                "UNSUPPORTED_FILE_TYPE",
                "Receipts must be a PDF or an image (JPEG, PNG, WebP) sent as a filePath.",
            )
        path = resolve_storage_path(request.file_path)
        warnings: list[str] = []
        if file_type == "pdf":
            lines, page_count, ocr_used = _pdf_lines(path, warnings)
        else:
            img = preprocess.load_image(path)
            lines, page_count, ocr_used = _ocr_image(img, 1), 1, True
        if not any(ln.text.strip() for ln in lines):
            raise ParserError("NO_TEXT_FOUND", "No text could be read from this file.")
        out = extract_fields(lines)
    except ParserError as exc:
        logger.info(
            "extract_receipt failed correlation_id=%s file_type=%s code=%s elapsed_ms=%d",
            correlation_id,
            file_type,
            exc.code,
            int((time.monotonic() - started) * 1000),
        )
        raise
    response = _build_response(out, page_count, ocr_used, warnings)
    logger.info(
        "extract_receipt ok correlation_id=%s file_type=%s page_count=%d engine=%s ocr_used=%s "
        "found=vendor:%s,date:%s,total:%s,tax:%s,invoice:%s gstins=%d elapsed_ms=%d",
        correlation_id,
        file_type,
        page_count,
        ocr.engine_name() if ocr_used else "none",
        ocr_used,
        out.vendor is not None,
        out.date is not None,
        out.total is not None,
        out.tax_amount is not None,
        out.invoice_number is not None,
        len(out.gstins),
        int((time.monotonic() - started) * 1000),
    )
    return response
