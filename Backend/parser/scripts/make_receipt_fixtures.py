"""Generate the synthetic receipt fixtures R1-R7 (T-1502 D9).

Run from Backend/parser:  uv run python scripts/make_receipt_fixtures.py
Synthetic names and valid-checksum synthetic GSTINs only; no real business. Deterministic
(seeded noise). The `.expected.json` goldens are NOT written here: they are the parser's
reviewed output (see tests/fixtures/receipts/README note in the ticket report).
"""

from __future__ import annotations

import random
import sys
from pathlib import Path

import numpy as np
import pymupdf
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.receipts.fields import gstin_check_char  # noqa: E402

OUT = Path(__file__).resolve().parents[1] / "tests" / "fixtures" / "receipts"


def gstin(state: str, pan: str, entity: str = "1") -> str:
    base = f"{state}{pan}{entity}Z"
    return base + gstin_check_char(base)


V1 = gstin("27", "AABCS1234F")
V2 = gstin("29", "AAACM5678K")
BUYER = gstin("27", "AAECD4321H")
V5 = gstin("07", "AABCN9876Q")
V6 = gstin("33", "AAACH2468L")

#: (label_or_text, right_value) rows; right_value is printed at x=400 on the same baseline.
Row = tuple[str, str]

R1: list[Row] = [
    ("Sunrise Office Supplies Pvt Ltd", ""),
    ("12 MG Road, Pune 411001", ""),
    (f"GSTIN: {V1}", ""),
    ("TAX INVOICE", ""),
    ("Invoice No: SOS/26-27/0042", ""),
    ("Invoice Date: 15/04/2026", ""),
    ("Bill To: Demo Buyer Traders", ""),
    ("Printer paper A4 (10 reams)", "4,500.00"),
    ("Toner cartridge (1)", "500.00"),
    ("Taxable Value", "5,000.00"),
    ("CGST @ 9%", "450.00"),
    ("SGST @ 9%", "450.00"),
    ("Grand Total", "5,900.00"),
    ("Amount in words: Rupees Five Thousand Nine Hundred Only", ""),
]
R2: list[Row] = [
    ("Meridian Logistics Services", ""),
    ("45 Brigade Road, Bengaluru 560001", ""),
    (f"GSTIN: {V2}", ""),
    ("TAX INVOICE", ""),
    ("Invoice No: MLS/2026/1187", ""),
    ("Date: 2026-05-02", ""),
    ("Bill To: Demo Buyer Traders", ""),
    (f"Buyer GSTIN: {BUYER}", ""),
    ("Freight charges", "25,000.00"),
    ("Taxable Value", "25,000.00"),
    ("IGST @ 18%", "4,500.00"),
    ("Total Amount", "29,500.00"),
]
R3: list[str] = [
    "Spice Garden Restaurant",
    "Station Road, Nashik",
    "Bill No: 1187",
    "Date: 21/05/2026",
    "Paneer Butter Masala      2     640.00",
    "Butter Naan               4     210.00",
    "Sub Total                 850.00",
    "CGST 2.5%                  21.25",
    "SGST 2.5%                  21.25",
    "Total                     892.50",
    "Thank you, visit again",
]
R4: list[str] = [
    "Corner Stationery Mart",
    "Cash Memo",
    "Cash Memo No: 332",
    "Date: 07-Mar-26",
    "Notebook x 5      150.00",
    "Gel pens x 10      95.00",
    "Total             245.00",
]
R5: list[Row] = [
    ("Northgate Hardware Co", ""),
    ("8 Karol Bagh, New Delhi 110005", ""),
    (f"GSTIN: {V5}", ""),
    ("TAX INVOICE", ""),
    ("Invoice No: NH/0911", ""),
    ("Invoice Date: 09/06/2026", ""),
    ("Cement bags (20)", "8,000.00"),
    ("Taxable Value", "8,000.00"),
    ("CGST @ 9%", "720.00"),
    ("SGST @ 9%", "720.00"),
    ("Grand Total", "9,440.00"),
]
R6: list[Row] = [
    ("Metro Hardware Stores", ""),
    ("77 Anna Salai, Chennai 600002", ""),
    (f"GSTIN: {V6}", ""),
    ("TAX INVOICE", ""),
    ("Invoice No: MH-2204", ""),
    ("Date: 03/04/2026", ""),
    ("Paint and fittings", "1,000.00"),
    ("Taxable Value", "1,000.00"),
    ("CGST @ 9%", "90.00"),
    ("SGST @ 9%", "90.00"),
    ("Total", "1,180.00"),
    ("Total", "1,298.00"),
]


def _font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for name in (
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Supplemental/Courier New.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


def _pdf_page(doc: pymupdf.Document, rows: list[Row]) -> None:
    page = doc.new_page(width=595, height=842)
    y = 60.0
    for i, (left, right) in enumerate(rows):
        size = 14 if i == 0 else 10
        page.insert_text((40, y), left, fontsize=size, fontname="helv")
        if right:
            page.insert_text((400, y), right, fontsize=10, fontname="helv")
        y += 22


def make_digital_pdf(rows: list[Row], dest: Path) -> None:
    doc = pymupdf.open()
    _pdf_page(doc, rows)
    doc.save(dest)
    doc.close()


def make_scanned_pdf(rows: list[Row], dest: Path) -> None:
    src = pymupdf.open()
    _pdf_page(src, rows)
    pix = src[0].get_pixmap(dpi=200, alpha=False)
    src.close()
    out = pymupdf.open()
    page = out.new_page(width=595, height=842)
    page.insert_image(page.rect, pixmap=pix)
    out.save(dest)
    out.close()


def _draw(lines: list[str], size: tuple[int, int], font_px: int) -> Image.Image:
    img = Image.new("RGB", size, "white")
    draw = ImageDraw.Draw(img)
    font = _font(font_px)
    y = 80
    for i, text in enumerate(lines):
        draw.text((70, y), text, fill="black", font=_font(font_px + 8) if i == 0 else font)
        y += int(font_px * 1.9)
    return img


def make_photo_jpeg(dest: Path) -> None:
    rng = np.random.default_rng(1502)
    img = _draw(R3, (1000, 1300), 34).rotate(4, expand=False, fillcolor=(235, 235, 230))
    arr = np.asarray(img).astype(np.int16)
    arr += rng.normal(0, 9, arr.shape).astype(np.int16)
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(dest, quality=82)


def main() -> None:
    random.seed(1502)
    OUT.mkdir(parents=True, exist_ok=True)
    make_digital_pdf(R1, OUT / "R1_digital_intrastate.pdf")
    make_digital_pdf(R2, OUT / "R2_digital_interstate.pdf")
    make_photo_jpeg(OUT / "R3_restaurant_photo.jpg")
    _draw(R4, (900, 800), 34).save(OUT / "R4_shop_receipt.png")
    make_scanned_pdf(R5, OUT / "R5_scanned_invoice.pdf")
    make_digital_pdf(R6, OUT / "R6_two_totals_ambiguous_date.pdf")
    Image.new("RGB", (800, 1000), "white").save(OUT / "R7_blank.png")
    print(f"wrote fixtures to {OUT}")


if __name__ == "__main__":
    main()
