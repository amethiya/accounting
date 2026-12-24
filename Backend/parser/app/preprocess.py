"""Image pre-processing ahead of OCR (T-1502 D4): pure functions, no file writes.

EXIF orientation, 40 MP guard, grayscale, scale to a 1600-2200 px long edge, light denoise,
deskew (0.5 to 15 degrees), and adaptive threshold for the Tesseract path only.
"""

from __future__ import annotations

import logging
from pathlib import Path

import cv2
import numpy as np
from numpy.typing import NDArray
from PIL import Image, ImageOps

from app.errors import ParserError, unreadable

logger = logging.getLogger("parser.preprocess")

MAX_PIXELS = 40_000_000
Image.MAX_IMAGE_PIXELS = MAX_PIXELS
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
_MIN_LONG, _MAX_LONG = 1600, 2200
_MIN_SKEW, _MAX_SKEW = 0.5, 15.0

Gray = NDArray[np.uint8]


def _u8(arr: object) -> Gray:
    return np.asarray(arr, dtype=np.uint8)


def load_image(path: Path) -> Image.Image:
    """Open an image by sniffing its real format (the request's fileType is not trusted)."""
    try:
        img = Image.open(path)
        if img.format not in ALLOWED_FORMATS:
            raise unreadable(logger, "image_format", "The file is not a JPEG, PNG or WebP image.")
        if img.width * img.height > MAX_PIXELS:
            raise unreadable(logger, "image_too_large", "The image is too large to read.")
        img.load()
        return img
    except ParserError:
        raise
    except Exception as exc:  # corrupt data, decompression bomb, not an image
        raise unreadable(
            logger, "image_open", "The file could not be read as an image.", exc
        ) from exc


def _to_gray(img: Image.Image) -> Gray:
    img = ImageOps.exif_transpose(img)
    if img.mode in ("RGBA", "LA", "P"):
        rgba = img.convert("RGBA")
        bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
        img = Image.alpha_composite(bg, rgba)
    return np.asarray(img.convert("L"), dtype=np.uint8)


def _scale(gray: Gray) -> Gray:
    h, w = gray.shape
    long_edge = max(h, w)
    if _MIN_LONG <= long_edge <= _MAX_LONG:
        return gray
    target = _MIN_LONG if long_edge < _MIN_LONG else _MAX_LONG
    factor = target / long_edge
    interp = cv2.INTER_CUBIC if factor > 1 else cv2.INTER_AREA
    return _u8(cv2.resize(gray, (round(w * factor), round(h * factor)), interpolation=interp))


def _rotate(gray: Gray, angle: float, fill: int) -> Gray:
    h, w = gray.shape
    m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    return _u8(
        cv2.warpAffine(
            gray,
            m,
            (w, h),
            flags=cv2.INTER_LINEAR,
            borderMode=cv2.BORDER_CONSTANT,
            borderValue=fill,
        )
    )


def estimate_skew(gray: Gray) -> float:
    """Dominant text angle in degrees (positive = text runs counter-clockwise), by
    maximising the variance of the row-sum profile of a small binarised copy."""
    h, w = gray.shape
    f = 800 / max(h, w)
    small = cv2.resize(
        gray, (max(1, round(w * f)), max(1, round(h * f))), interpolation=cv2.INTER_AREA
    )
    _, thr = cv2.threshold(small, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    binary = _u8(thr)
    if cv2.countNonZero(binary) < 50:
        return 0.0

    def score(angle: float) -> float:
        rotated = _rotate(binary, angle, 0)
        return float(np.var(rotated.sum(axis=1, dtype=np.float64)))

    coarse = max(np.arange(-_MAX_SKEW, _MAX_SKEW + 0.01, 1.0), key=score)
    fine = max(np.arange(coarse - 1.0, coarse + 1.01, 0.25), key=score)
    return float(fine)


def prepare(img: Image.Image, *, binarise: bool) -> Gray:
    """Grayscale, scaled, denoised and deskewed page image ready for an OCR engine."""
    gray = _scale(_to_gray(img))
    gray = _u8(cv2.fastNlMeansDenoising(gray, None, 5, 7, 21))
    angle = estimate_skew(gray)
    if _MIN_SKEW <= abs(angle) <= _MAX_SKEW:
        gray = _rotate(gray, angle, 255)
    if binarise:
        gray = _u8(
            cv2.adaptiveThreshold(
                gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 15
            )
        )
    return gray
