"""OCR engine adapter (T-1502 D3).

`OcrEngine.read(image) -> list[OcrLine]`, lines in reading order. Engines: `paddle`
(PaddleOCR detection and recognition models; see `rapid.py`) and `tesseract`. The engine is
loaded once, lazily, and cached; if it cannot load, `get_engine()` returns None and callers
refuse OCR-needing files with OCR_UNAVAILABLE. Nothing is downloaded while serving.
"""

from __future__ import annotations

import logging
import threading
from dataclasses import dataclass
from typing import Protocol

import numpy as np
from numpy.typing import NDArray

from app.config import get_settings

logger = logging.getLogger("parser.ocr")


@dataclass(frozen=True)
class OcrLine:
    text: str
    confidence: float  # 0..1
    bbox: tuple[float, float, float, float]  # x0, y0, x1, y1


@dataclass(frozen=True)
class OcrWord:
    """A fragment with a box, before lines are assembled (also used for PDF text words)."""

    text: str
    confidence: float
    bbox: tuple[float, float, float, float]


class OcrEngine(Protocol):
    name: str

    #: True when the engine wants an adaptively thresholded image (Tesseract).
    wants_binarised: bool

    def read(self, image: NDArray[np.uint8]) -> list[OcrLine]: ...


def assemble_lines(words: list[OcrWord]) -> list[OcrLine]:
    """Merge fragments into reading-order lines: top-to-bottom, then left-to-right.

    Fragments whose vertical centres are within 0.6 x the median fragment height of the
    current line's running centre share a line (merge by baseline).
    """
    items = [w for w in words if w.text.strip()]
    if not items:
        return []
    heights = sorted(max(w.bbox[3] - w.bbox[1], 1.0) for w in items)
    tol = 0.6 * heights[len(heights) // 2]
    items.sort(key=lambda w: (w.bbox[1] + w.bbox[3]) / 2)
    rows: list[list[OcrWord]] = []
    centres: list[float] = []
    for w in items:
        cy = (w.bbox[1] + w.bbox[3]) / 2
        if rows and abs(cy - centres[-1]) <= tol:
            rows[-1].append(w)
            centres[-1] = sum((x.bbox[1] + x.bbox[3]) / 2 for x in rows[-1]) / len(rows[-1])
        else:
            rows.append([w])
            centres.append(cy)
    lines: list[OcrLine] = []
    for row in rows:
        row.sort(key=lambda w: w.bbox[0])
        lines.append(
            OcrLine(
                text=" ".join(w.text.strip() for w in row),
                confidence=sum(w.confidence for w in row) / len(row),
                bbox=(
                    min(w.bbox[0] for w in row),
                    min(w.bbox[1] for w in row),
                    max(w.bbox[2] for w in row),
                    max(w.bbox[3] for w in row),
                ),
            )
        )
    return lines


_lock = threading.Lock()
_loaded = False
_engine: OcrEngine | None = None


def _load() -> OcrEngine | None:
    settings = get_settings()
    wanted = settings.ocr_engine
    if wanted == "none":
        return None
    try:
        if wanted == "paddle":
            from app.ocr.rapid import RapidOcrEngine

            return RapidOcrEngine(settings.ocr_model_dir)
        from app.ocr.tess import TesseractEngine

        return TesseractEngine()
    except Exception as exc:  # engine package or binary missing, model load failure
        logger.warning("ocr_engine_unavailable engine=%s exception=%s", wanted, type(exc).__name__)
        return None


def get_engine() -> OcrEngine | None:
    global _loaded, _engine
    if not _loaded:
        with _lock:
            if not _loaded:
                _engine = _load()
                _loaded = True
                logger.info("ocr_engine_loaded engine=%s", _engine.name if _engine else "none")
    return _engine


def engine_name() -> str:
    """The engine actually loaded: "paddle", "tesseract" or "none"."""
    engine = get_engine()
    return engine.name if engine is not None else "none"


def reset_for_tests() -> None:
    global _loaded, _engine
    with _lock:
        _loaded = False
        _engine = None
