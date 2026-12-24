"""`tesseract` engine via pytesseract. Needs the system `tesseract` binary."""

from __future__ import annotations

import numpy as np
import pytesseract
from numpy.typing import NDArray
from PIL import Image

from app.ocr import OcrLine, OcrWord, assemble_lines


class TesseractEngine:
    name = "tesseract"
    wants_binarised = True

    def __init__(self) -> None:
        pytesseract.get_tesseract_version()  # raises when the binary is missing

    def read(self, image: NDArray[np.uint8]) -> list[OcrLine]:
        data = pytesseract.image_to_data(
            Image.fromarray(image),
            lang="eng",
            config="--psm 6",
            output_type=pytesseract.Output.DICT,
        )
        words: list[OcrWord] = []
        for i, text in enumerate(data["text"]):
            conf = float(data["conf"][i])
            if not str(text).strip() or conf < 0:
                continue
            x, y, w, h = (int(data[k][i]) for k in ("left", "top", "width", "height"))
            words.append(OcrWord(str(text), min(1.0, conf / 100), (x, y, x + w, y + h)))
        return assemble_lines(words)
