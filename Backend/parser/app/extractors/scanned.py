"""Scanned/image statement extractor (OCR path).

STUB (statement path stays out of scope; T-1502 built the reusable `app/ocr/` package and
`app/preprocess.py` it will use) — Phase 4 (HANDOFF.md §8, §6.3). Will run `app/preprocess.py`
(deskew, denoise, threshold via Pillow/OpenCV) ahead of OCR via PaddleOCR
(preferred) or pytesseract, for scanned PDFs and photographed statements.
"""

from __future__ import annotations

from app.models import ExtractStatementResponse


def extract(
    file_path: str,
    *,
    bank_hint: str | None = None,
    password: str | None = None,
) -> ExtractStatementResponse:
    """Extract transaction rows from a scanned PDF or image via OCR.

    Not implemented in Phase 1 (scaffolding only). Real extraction arrives
    in Phase 4.
    """
    raise NotImplementedError("scanned/OCR extractor arrives in Phase 4 (see HANDOFF.md §8)")
