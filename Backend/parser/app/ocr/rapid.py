"""`paddle` engine: PaddleOCR detection and recognition models on ONNX Runtime.

Stated deviation from HANDOFF §2 (T-1502 D3): the `paddleocr` package downloads its models
at first use, which the service must never do; `rapidocr-onnxruntime` runs the same
PaddleOCR models from files shipped in its wheel, so nothing is fetched while serving.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
from numpy.typing import NDArray
from rapidocr_onnxruntime import RapidOCR

from app.ocr import OcrLine, OcrWord, assemble_lines


class RapidOcrEngine:
    name = "paddle"
    wants_binarised = False

    def __init__(self, model_dir: str | None = None) -> None:
        kwargs: dict[str, Any] = {}
        if model_dir:
            root = Path(model_dir)
            for key, fname in (
                ("det_model_path", "det.onnx"),
                ("rec_model_path", "rec.onnx"),
                ("cls_model_path", "cls.onnx"),
            ):
                if (root / fname).is_file():
                    kwargs[key] = str(root / fname)
        self._ocr = RapidOCR(**kwargs)

    def read(self, image: NDArray[np.uint8]) -> list[OcrLine]:
        result, _ = self._ocr(image, use_cls=False)
        words: list[OcrWord] = []
        for box, text, score in result or []:
            xs = [float(p[0]) for p in box]
            ys = [float(p[1]) for p in box]
            words.append(
                OcrWord(
                    str(text),
                    max(0.0, min(1.0, float(score))),
                    (min(xs), min(ys), max(xs), max(ys)),
                )
            )
        return assemble_lines(words)
