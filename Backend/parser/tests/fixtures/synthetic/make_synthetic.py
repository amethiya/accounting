"""Generates the SYNTHETIC statement fixtures and their hand-written expected JSON.

Every name, account number and amount here is invented. Nothing is copied from a real
statement. The expected output is written from the truth data below, NOT produced by the
parser, so the fixtures cross-check the parser rather than echo it.

Run from anywhere:   uv run python tests/fixtures/synthetic/make_synthetic.py

PDFs use PyMuPDF; .xlsx/.csv use openpyxl and the csv module (all project dependencies).
Two fixtures need throwaway tooling that is NOT a project dependency, so they are generated
once and committed. This script regenerates them only when the tool is importable:
  * amount_drcr.xls   needs xlwt                     (uv run --with xlwt ...)
  * encrypted.xlsx    needs msoffcrypto-tool         (uv run --with msoffcrypto-tool ...)
"""

from __future__ import annotations

import csv
import io
import json
from datetime import datetime
from pathlib import Path
from typing import Any

import openpyxl
import pymupdf

OUT = Path(__file__).resolve().parent

# --------------------------------------------------------------------- truth data
# (ISO date, narration, reference, side, amount, balance after)
TX: list[tuple[str, str, str | None, str, str, str]] = [
    (
        "2026-04-01",
        "UPI/DR/451203998812/SHREE TRADERS/HDFC/paid for stock",
        "451203998812",
        "debit",
        "18500.00",
        "81500.00",
    ),
    (
        "2026-04-03",
        "NEFT CR-ICIC0000104-VIKRAM ENTERPRISE-INV 0042",
        "ICICN52260403119",
        "credit",
        "42000.00",
        "123500.00",
    ),
    ("2026-04-05", "BANK CHARGES INCL GST", None, "debit", "23.60", "123476.40"),
    (
        "2026-04-07",
        "IMPS/P2A/412345678901/OLA CABS/HDFC/cab fare",
        "412345678901",
        "debit",
        "1250.00",
        "122226.40",
    ),
    (
        "2026-04-10",
        "RTGS CR-SBIN0000123-KRISHNA STEELS PVT LTD-SBINR52026040312345",
        "SBINR52026040312345",
        "credit",
        "250000.50",
        "372226.90",
    ),
    ("2026-04-12", "CHQ DEP/000123/SHARMA & SONS", "000123", "credit", "15000.00", "387226.90"),
]

# narration -> (channel, counterpartyName, counterpartyVpa): the ticket's specification table.
WHO: dict[str, tuple[str, str | None, str | None]] = {
    TX[0][1]: ("upi", "SHREE TRADERS", None),
    TX[1][1]: ("neft", "VIKRAM ENTERPRISE", None),
    TX[2][1]: ("bank", None, None),
    TX[3][1]: ("imps", "OLA CABS", None),
    TX[4][1]: ("rtgs", "KRISHNA STEELS PVT LTD", None),
    TX[5][1]: ("cheque", "SHARMA & SONS", None),
    "UPI-RAM ENTERPRISES-ramenterprises@okicici-ICIC0001234-412398765432-SPARES": (
        "upi",
        "RAM ENTERPRISES",
        "ramenterprises@okicici",
    ),
    "UPI/CR/412398765432/9876543210@ybl/Payment": ("upi", None, "9876543210@ybl"),
    "RTGS CR-SBIN0000123- KRISHNA STEELS PVT LTD- SBINR520260403 12345": (
        "rtgs",
        "KRISHNA STEELS PVT LTD",
        None,
    ),
    "NEFT/N123456789012/RAM ENTP/SPARES": ("neft", "RAM ENTP", None),
}

OPENING = "100000.00"
CLOSING = "387226.90"
PERIOD = ("2026-04-01", "2026-04-30")
ACCOUNT = "XXXXXX1234"


def indian(amount: str) -> str:
    """'250000.50' -> '2,50,000.50' (lakh/crore grouping, as Indian banks print)."""
    whole, _, frac = amount.partition(".")
    neg = whole.startswith("-")
    whole = whole.lstrip("-")
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]
        parts = []
        while len(head) > 2:
            parts.insert(0, head[-2:])
            head = head[:-2]
        if head:
            parts.insert(0, head)
        whole = ",".join(parts + [tail])
    return ("-" if neg else "") + whole + ("." + frac if frac else "")


def dmy(iso: str, sep: str = "/", short: bool = False) -> str:
    y, m, d = iso.split("-")
    return f"{d}{sep}{m}{sep}{y[2:] if short else y}"


def expected_row(
    iso: str,
    narration: str,
    reference: str | None,
    side: str,
    amount: str,
    balance: str | None,
    *,
    confidence: float = 1.0,
    page: int = 1,
    source_row: int | None = None,
) -> dict[str, Any]:
    channel, name, vpa = WHO[narration]
    return {
        "date": iso,
        "narration": narration,
        "reference": reference,
        "debit": amount if side == "debit" else None,
        "credit": amount if side == "credit" else None,
        "balance": balance,
        "confidence": confidence,
        "page": page,
        "channel": channel,
        "counterpartyName": name,
        "counterpartyVpa": vpa,
        "sourceRow": source_row,
    }


def pdf_meta(pages: int, warnings: list[str] | None = None, **over: Any) -> dict[str, Any]:
    meta: dict[str, Any] = {
        "bankDetected": "SYNB",
        "pageCount": pages,
        "parserUsed": "digital_pdf:generic",
        "warnings": warnings or [],
        "openingBalance": OPENING,
        "closingBalance": CLOSING,
        "periodFrom": PERIOD[0],
        "periodTo": PERIOD[1],
        "accountNumber": ACCOUNT,
        "appliedMapping": None,
    }
    meta.update(over)
    return meta


def write_json(name: str, payload: Any) -> None:
    (OUT / name).write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n")


# --------------------------------------------------------------------------- PDFs
FONT, BOLD, SIZE = "helv", "hebo", 8.0


class Pdf:
    """Landscape statement pages drawn with absolute positions."""

    def __init__(self) -> None:
        self.doc = pymupdf.open()
        self.page: pymupdf.Page | None = None
        self.y = 0.0

    def new_page(
        self, title: str, header_x: dict[str, tuple[str, float, str]], first: bool
    ) -> None:
        self.page = self.doc.new_page(width=842, height=595)
        p = self.page
        p.insert_text(
            (30, 40),
            "Synthetic Test Bank" + ("" if first else " (continued)"),
            fontsize=12,
            fontname=BOLD,
        )
        if first:
            p.insert_text((30, 58), "Account Statement", fontsize=9, fontname=FONT)
            p.insert_text((30, 70), "Account Number : " + ACCOUNT, fontsize=8, fontname=FONT)
            p.insert_text((30, 82), "IFSC : SYNB0000104", fontsize=8, fontname=FONT)
            p.insert_text(
                (30, 94), "Statement Period : 01/04/2026 to 30/04/2026", fontsize=8, fontname=FONT
            )
        self.y = 118.0
        for label, (align, x, _key) in header_x.items():
            self.text(label, x, align, bold=True)
        self.y += 16

    def text(self, s: str, x: float, align: str = "l", bold: bool = False) -> None:
        assert self.page is not None
        font = BOLD if bold else FONT
        if align == "r":
            x -= pymupdf.get_text_length(s, fontname=font, fontsize=SIZE)
        self.page.insert_text((x, self.y), s, fontsize=SIZE, fontname=font)

    def footer(self, n: int, total: int) -> None:
        assert self.page is not None
        self.page.insert_text((30, 560), f"Page {n} of {total}", fontsize=7, fontname=FONT)
        self.page.insert_text(
            (300, 560),
            "This is a computer generated statement and does not require a signature.",
            fontsize=7,
            fontname=FONT,
        )


# Separate withdrawal/deposit layout: label -> (alignment, x, key)
SEP_HEADERS = {
    "Txn Date": ("l", 30.0, "date"),
    "Narration": ("l", 100.0, "narr"),
    "Chq/Ref No": ("l", 400.0, "ref"),
    "Withdrawal Amt": ("r", 560.0, "debit"),
    "Deposit Amt": ("r", 650.0, "credit"),
    "Balance": ("r", 750.0, "bal"),
}


def draw_separate(
    pdf: Pdf,
    pages: list[list[dict[str, Any]]],
    headers: dict[str, tuple[str, float, str]] = SEP_HEADERS,
) -> None:
    """Each item: {'kind': 'txn'|'label', ...}. Narration/ref are lists of printed lines."""
    x = {key: (a, xx) for _l, (a, xx, key) in headers.items()}
    for n, items in enumerate(pages, 1):
        pdf.new_page("", headers, first=n == 1)
        for it in items:
            top = pdf.y
            if it["kind"] == "label":
                pdf.text(it["label"], x["narr"][1])
                if it.get("bal"):
                    pdf.text(it["bal"], x["bal"][1], "r")
                pdf.y += 16
                continue
            pdf.text(it["date"], x["date"][1])
            for i, line in enumerate(it["narr"]):
                pdf.y = top + i * 10
                pdf.text(line, x["narr"][1])
            for i, line in enumerate(it.get("ref", [])):
                pdf.y = top + i * 10
                pdf.text(line, x["ref"][1])
            pdf.y = top
            if it.get("debit"):
                pdf.text(it["debit"], x["debit"][1], "r")
            if it.get("credit"):
                pdf.text(it["credit"], x["credit"][1], "r")
            pdf.text(it["bal"], x["bal"][1], "r")
            pdf.y = top + len(it["narr"]) * 10 + 6
        pdf.footer(n, len(pages))


def txn_item(t: tuple[str, str, str | None, str, str, str], **over: Any) -> dict[str, Any]:
    iso, narr, ref, side, amount, bal = t
    item: dict[str, Any] = {
        "kind": "txn",
        "date": dmy(iso),
        "narr": [narr],
        "ref": [ref] if ref else [],
        "bal": indian(bal),
    }
    item["debit" if side == "debit" else "credit"] = indian(amount)
    item.update(over)
    return item


def make_separate_drcr() -> None:
    pdf = Pdf()
    draw_separate(
        pdf,
        [
            [
                {"kind": "label", "label": "Opening Balance", "bal": indian(OPENING)},
                txn_item(TX[0]),
                txn_item(TX[1]),
            ],
            [txn_item(TX[2]), txn_item(TX[3])],
            [
                txn_item(TX[4]),
                txn_item(TX[5]),
                {"kind": "label", "label": "Closing Balance", "bal": indian(CLOSING)},
            ],
        ],
    )
    pdf.doc.save(OUT / "separate_drcr.pdf")
    rows = [expected_row(*t, page=1 + i // 2) for i, t in enumerate(TX)]
    write_json("separate_drcr.expected.json", {"rows": rows, "meta": pdf_meta(3)})


def make_single_amount() -> None:
    headers = {
        "Date": ("l", 30.0, "date"),
        "Particulars": ("l", 100.0, "narr"),
        "Amount": ("r", 560.0, "amt"),
        "Dr/Cr": ("l", 600.0, "ind"),
        "Balance": ("l", 690.0, "bal"),
    }
    ram = "UPI-RAM ENTERPRISES-ramenterprises@okicici-ICIC0001234-412398765432-SPARES"
    rows_in = [
        ("2026-04-01", TX[0][1], "Dr", "18,500.00", "81,500.00 Cr"),
        ("2026-04-03", TX[1][1], "Cr", "42,000.00", "1,23,500.00 Cr"),
        ("2026-04-05", TX[3][1], "Dr", "1,30,000.00", "6,500.00 Dr"),
        ("2026-04-09", ram, "Cr", "10,000.00", "3,500.00 Cr"),
    ]  # 03/04/2026 must come out as 2026-04-03 (never 2026-03-04)
    pdf = Pdf()
    pdf.new_page("", headers, first=True)
    pdf.y = 134.0
    top = pdf.y
    pdf.text("Opening Balance", 100.0)
    pdf.text("1,00,000.00 Cr", 690.0)
    pdf.y = top + 16
    for iso, narr, ind, amt, bal in rows_in:
        pdf.text(dmy(iso), 30.0)
        pdf.text(narr, 100.0)
        pdf.text(amt, 560.0, "r")
        pdf.text(ind, 600.0)
        pdf.text(bal, 690.0)
        pdf.y += 16
    pdf.text("Closing Balance", 100.0)
    pdf.text("3,500.00 Cr", 690.0)
    pdf.footer(1, 1)
    pdf.doc.save(OUT / "single_amount_indicator.pdf")
    exp = [
        expected_row("2026-04-01", TX[0][1], None, "debit", "18500.00", "81500.00"),
        expected_row("2026-04-03", TX[1][1], None, "credit", "42000.00", "123500.00"),
        expected_row("2026-04-05", TX[3][1], None, "debit", "130000.00", "-6500.00"),
        expected_row("2026-04-09", ram, None, "credit", "10000.00", "3500.00"),
    ]
    write_json(
        "single_amount_indicator.expected.json",
        {"rows": exp, "meta": pdf_meta(1, closingBalance="3500.00")},
    )


def make_multiline() -> None:
    upi_cr = "UPI/CR/412398765432/9876543210@ybl/Payment"
    pdf = Pdf()
    items = [
        txn_item(TX[0], narr=["UPI/DR/451203998812/SHREE", "TRADERS/HDFC/paid for stock"]),
        txn_item(
            TX[1],
            narr=["NEFT CR-ICIC0000104-VIKRAM", "ENTERPRISE-INV", "0042"],
            ref=["ICICN5226", "0403119"],
        ),
        txn_item(
            TX[4],
            narr=["RTGS CR-SBIN0000123-", "KRISHNA STEELS", "PVT LTD-", "SBINR520260403", "12345"],
            ref=["SBINR52026040312345"],
        ),
        {
            "kind": "txn",
            "date": "13/04/2026",
            "narr": ["UPI/CR/412398765432/9876543210@", "ybl/Payment"],
            "ref": ["412398765432"],
            "credit": indian("500.00"),
            "bal": indian("374000.50"),
        },
    ]
    # Balances follow the printed amounts: 81,500.00 -> 123,500.00 -> 373,500.50 -> 374,000.50
    items[2]["bal"] = indian("373500.50")
    items[3]["bal"] = indian("374000.50")
    draw_separate(pdf, [items])
    pdf.doc.save(OUT / "multiline_narration.pdf")
    exp = [
        expected_row("2026-04-01", TX[0][1], "451203998812", "debit", "18500.00", "81500.00"),
        expected_row("2026-04-03", TX[1][1], TX[1][2], "credit", "42000.00", "123500.00"),
        expected_row(
            "2026-04-10",
            "RTGS CR-SBIN0000123- KRISHNA STEELS PVT LTD- SBINR520260403 12345",
            "SBINR52026040312345",
            "credit",
            "250000.50",
            "373500.50",
            confidence=0.95,
        ),
        expected_row("2026-04-13", upi_cr, "412398765432", "credit", "500.00", "374000.50"),
    ]
    write_json(
        "multiline_narration.expected.json",
        {"rows": exp, "meta": pdf_meta(1, openingBalance=None, closingBalance=None)},
    )


def make_newest_first() -> None:
    headers = dict(SEP_HEADERS)
    headers = {
        "Tran Date" if k == "Txn Date" else "Transaction Details" if k == "Narration" else k: v
        for k, v in headers.items()
    }
    latest_first = list(reversed(TX[2:]))
    items = [txn_item(t, date=dmy(t[0], "-", short=True)) for t in latest_first]
    pdf = Pdf()
    draw_separate(pdf, [items], headers)
    pdf.doc.save(OUT / "newest_first.pdf")
    rows = [expected_row(*t, confidence=0.98) for t in latest_first]
    write_json(
        "newest_first.expected.json",
        {"rows": rows, "meta": pdf_meta(1, openingBalance=None, closingBalance=None)},
    )


def make_encrypted() -> None:
    pdf = Pdf()
    draw_separate(pdf, [[txn_item(TX[0]), txn_item(TX[1])]])
    pdf.doc.save(
        OUT / "encrypted.pdf",
        encryption=pymupdf.PDF_ENCRYPT_AES_256,
        user_pw="test1234",
        owner_pw="owner-test-1234",
    )
    rows = [expected_row(*t) for t in TX[:2]]
    write_json(
        "encrypted.expected.json",
        {"rows": rows, "meta": pdf_meta(1, openingBalance=None, closingBalance=None)},
    )


def make_image_only() -> None:
    src = Pdf()
    draw_separate(src, [[txn_item(TX[0]), txn_item(TX[1])]])
    pix = src.doc[0].get_pixmap(dpi=100)
    doc = pymupdf.open()
    page = doc.new_page(width=842, height=595)
    page.insert_image(page.rect, stream=pix.tobytes("png"))
    doc.save(OUT / "image_only.pdf")


def make_unreadable_amount() -> None:
    items = [txn_item(t) for t in TX[:4]]
    items[2]["debit"] = "23.6O"  # letter O: unreadable
    pdf = Pdf()
    draw_separate(pdf, [items])
    pdf.doc.save(OUT / "unreadable_amount.pdf")
    rows = [
        expected_row(*TX[0]),
        expected_row(*TX[1]),
        # Skipped row 3 breaks the balance chain: this row's balance no longer follows.
        expected_row(*TX[3], confidence=0.70),
    ]
    write_json(
        "unreadable_amount.expected.json",
        {
            "rows": rows,
            "meta": pdf_meta(
                1,
                ["page 1: row dated 2026-04-05 skipped — amount unreadable"],
                openingBalance=None,
                closingBalance=None,
            ),
        },
    )


# ------------------------------------------------------------------ spreadsheets
def sheet_meta(
    pages: int, parser: str, mapping: dict[str, Any], warnings: list[str] | None = None, **over: Any
) -> dict[str, Any]:
    meta = pdf_meta(pages, warnings, parserUsed=parser, appliedMapping=mapping)
    meta.update(over)
    return meta


def make_auto_drcr_xlsx() -> None:
    wb = openpyxl.Workbook()
    ws = wb.active
    assert ws is not None
    ws.title = "Statement"
    for r, text in enumerate(
        [
            "Synthetic Test Bank",
            "Account Statement",
            "Account Number: " + ACCOUNT,
            "IFSC: SYNB0000104",
            "Statement period: 01/04/2026 to 30/04/2026",
        ],
        1,
    ):
        ws.cell(r, 1, text)
    ws.append([])  # row 6, blank
    ws.append(["Txn Date", "Narration", "Chq/Ref No", "Withdrawal", "Deposit", "Balance"])
    ws.append([None, "Opening Balance", None, None, None, float(OPENING)])
    for iso, narr, ref, side, amount, bal in TX:
        ws.append(
            [
                datetime.fromisoformat(iso),
                narr,
                ref,
                float(amount) if side == "debit" else None,
                float(amount) if side == "credit" else None,
                float(bal),
            ]
        )
    ws.append(["Total", None, None, 20773.6, 307000.5, float(CLOSING)])
    ws.append([])
    ws.append([])
    ws.append(["This is a computer generated statement and does not require a signature."])
    wb.save(OUT / "auto_drcr.xlsx")
    mapping = {
        "sheetName": None,
        "headers": {
            "date": "Txn Date",
            "narration": "Narration",
            "reference": "Chq/Ref No",
            "debit": "Withdrawal",
            "credit": "Deposit",
            "balance": "Balance",
        },
        "dateOrder": "auto",
    }
    rows = [expected_row(*t, source_row=9 + i) for i, t in enumerate(TX)]
    write_json(
        "auto_drcr.expected.json",
        {"rows": rows, "meta": sheet_meta(1, "spreadsheet:generic", mapping)},
    )


def _inject_float_noise(path: Path) -> None:
    """openpyxl rounds floats to 15 digits when writing, so patch the raw XML to store the
    IEEE-754 noise value 0.30000000000000004 that a formula such as =0.1+0.2 caches."""
    import zipfile

    with zipfile.ZipFile(path) as src:
        members = {name: src.read(name) for name in src.namelist()}
    sheet = "xl/worksheets/sheet1.xml"
    assert b"<v>0.111</v>" in members[sheet]
    members[sheet] = members[sheet].replace(b"<v>0.111</v>", b"<v>0.30000000000000004</v>")
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as out:
        for name, data in members.items():
            out.writestr(name, data)


def make_float_noise_xlsx() -> None:
    wb = openpyxl.Workbook()
    ws = wb.active
    assert ws is not None
    ws.title = "Noise"
    ws.append(["Date", "Narration", "Debit", "Credit", "Balance"])
    d = datetime(2026, 4, 1)
    ws.append([d, "NEFT/N123456789012/RAM ENTP/SPARES", None, 0.111, 100000.3])
    ws.append([d, TX[0][1], 1234.5, None, 98765.8])
    ws.append([d, "BANK CHARGES INCL GST", 0.125, None, 98765.675])
    ws.append([d, TX[3][1], 100, None, 98665.8])
    wb.save(OUT / "float_noise.xlsx")
    _inject_float_noise(OUT / "float_noise.xlsx")
    mapping = {
        "sheetName": None,
        "headers": {
            "date": "Date",
            "narration": "Narration",
            "debit": "Debit",
            "credit": "Credit",
            "balance": "Balance",
        },
        "dateOrder": "auto",
    }
    rows = [
        expected_row(
            "2026-04-01",
            "NEFT/N123456789012/RAM ENTP/SPARES",
            None,
            "credit",
            "0.30",
            "100000.30",
            confidence=0.95,
            source_row=2,
        ),
        expected_row("2026-04-01", TX[0][1], None, "debit", "1234.50", "98765.80", source_row=3),
        expected_row("2026-04-01", TX[3][1], None, "debit", "100.00", "98665.80", source_row=5),
    ]
    write_json(
        "float_noise.expected.json",
        {
            "rows": rows,
            "meta": sheet_meta(
                1,
                "spreadsheet:generic",
                mapping,
                ["Sheet Noise row 4 skipped — amount has more than 2 decimal places"],
                bankDetected=None,
                openingBalance=None,
                closingBalance=None,
                periodFrom=None,
                periodTo=None,
                accountNumber=None,
            ),
        },
    )


def make_multi_sheet_xlsx() -> None:
    wb = openpyxl.Workbook()
    apr = wb.active
    assert apr is not None
    apr.title = "Apr"
    may = wb.create_sheet("May")
    calc = wb.create_sheet("Calc")
    calc.sheet_state = "hidden"
    calc.append(["scratch", 1, 2])
    header = ["Date", "Description", "Debit", "Credit", "Balance"]
    apr.append(header)
    apr.append([datetime(2026, 4, 1), TX[0][1], 18500.0, None, 81500.0])
    apr.append([datetime(2026, 4, 3), TX[1][1], None, 42000.0, 123500.0])
    may.append(header)
    may.append([datetime(2026, 5, 2), TX[3][1], 1250.0, None, 122250.0])
    may.append([datetime(2026, 5, 9), TX[5][1], None, 15000.0, 137250.0])
    wb.save(OUT / "multi_sheet.xlsx")
    mapping = {
        "sheetName": None,
        "headers": {
            "date": "Date",
            "narration": "Description",
            "debit": "Debit",
            "credit": "Credit",
            "balance": "Balance",
        },
        "dateOrder": "auto",
    }
    rows = [
        expected_row(
            "2026-04-01", TX[0][1], None, "debit", "18500.00", "81500.00", page=1, source_row=2
        ),
        expected_row(
            "2026-04-03", TX[1][1], None, "credit", "42000.00", "123500.00", page=1, source_row=3
        ),
        expected_row(
            "2026-05-02", TX[3][1], None, "debit", "1250.00", "122250.00", page=2, source_row=2
        ),
        expected_row(
            "2026-05-09", TX[5][1], None, "credit", "15000.00", "137250.00", page=2, source_row=3
        ),
    ]
    write_json(
        "multi_sheet.expected.json",
        {
            "rows": rows,
            "meta": sheet_meta(
                2,
                "spreadsheet:generic",
                mapping,
                ["Sheet 'Calc' skipped — it is hidden."],
                bankDetected=None,
                openingBalance=None,
                closingBalance=None,
                periodFrom=None,
                periodTo=None,
                accountNumber=None,
            ),
        },
    )


def make_xls() -> None:
    try:
        import xlwt  # type: ignore[import-not-found,unused-ignore]
    except ImportError:
        print("xlwt not installed: keeping the committed amount_drcr.xls")
    else:
        wb = xlwt.Workbook()
        ws = wb.add_sheet("Statement")
        date_style = xlwt.easyxf(num_format_str="DD/MM/YYYY")
        for c, h in enumerate(["Date", "Description", "Amount", "Dr/Cr", "Balance"]):
            ws.write(0, c, h)
        for r, (iso, narr, _ref, side, amount, bal) in enumerate(TX[:4], 1):
            ws.write(r, 0, datetime.fromisoformat(iso), date_style)
            ws.write(r, 1, narr)
            ws.write(r, 2, float(amount))
            ws.write(r, 3, "Dr" if side == "debit" else "Cr")
            ws.write(r, 4, float(bal))
        wb.save(str(OUT / "amount_drcr.xls"))
    mapping = {
        "sheetName": None,
        "headers": {
            "date": "Date",
            "narration": "Description",
            "amount": "Amount",
            "drCr": "Dr/Cr",
            "balance": "Balance",
        },
        "dateOrder": "auto",
    }
    rows = [
        expected_row(*(t[0], t[1], None, t[3], t[4], t[5]), source_row=2 + i)
        for i, t in enumerate(TX[:4])
    ]
    write_json(
        "amount_drcr.expected.json",
        {
            "rows": rows,
            "meta": sheet_meta(
                1,
                "spreadsheet:generic",
                mapping,
                bankDetected=None,
                openingBalance=None,
                closingBalance=None,
                periodFrom=None,
                periodTo=None,
                accountNumber=None,
            ),
        },
    )


def write_csv(
    name: str, header: list[str], rows: list[list[str]], *, delimiter: str = ",", bom: bool = False
) -> None:
    buf = io.StringIO()
    csv.writer(buf, delimiter=delimiter, lineterminator="\r\n").writerows([header, *rows])
    (OUT / name).write_bytes((b"\xef\xbb\xbf" if bom else b"") + buf.getvalue().encode("utf-8"))


def make_signed_csv() -> None:
    rows_in = [[dmy(t[0]), t[1], ("-" if t[3] == "debit" else "") + t[4], t[5]] for t in TX[:4]]
    write_csv(
        "signed_amount.csv",
        ["Date", "Description", "Amount", "Balance"],
        rows_in,
        delimiter=";",
        bom=True,
    )
    mapping = {
        "sheetName": None,
        "headers": {
            "date": "Date",
            "narration": "Description",
            "amount": "Amount",
            "balance": "Balance",
        },
        "amountSign": "negative_is_debit",
        "dateOrder": "auto",
    }
    rows = [
        expected_row(t[0], t[1], None, t[3], t[4], t[5], confidence=0.90, source_row=2 + i)
        for i, t in enumerate(TX[:4])
    ]
    write_json(
        "signed_amount.expected.json",
        {
            "rows": rows,
            "meta": sheet_meta(
                1,
                "csv:generic",
                mapping,
                [
                    "Amount sign convention was not given; chosen from the balance column: "
                    "negative amounts are debits."
                ],
                bankDetected=None,
                openingBalance=None,
                closingBalance=None,
                periodFrom=None,
                periodTo=None,
                accountNumber=None,
            ),
        },
    )


def _trim(row: list[str]) -> list[str]:
    out = list(row)
    while out and not out[-1]:
        out.pop()
    return out


def make_odd_headers_csv() -> None:
    body = [
        [dmy(t[0]), t[1], t[4] if t[3] == "debit" else "", t[4] if t[3] == "credit" else ""]
        for t in TX[:4]
    ]
    write_csv("odd_headers.csv", ["When", "What", "Out", "In"], body)
    write_json(
        "odd_headers.expected_error.json",
        {
            "error": {
                "code": "COLUMN_MAPPING_REQUIRED",
                "message": "Could not identify the date, narration and amount columns. "
                "Map them once and upload again.",
                "details": {
                    "sheets": [
                        {
                            "name": None,
                            "candidates": [
                                {"headerRow": 1, "headers": ["When", "What", "Out", "In"]},
                                {"headerRow": 2, "headers": _trim(body[0])},
                                {"headerRow": 3, "headers": _trim(body[1])},
                            ],
                            "sampleRows": body,
                        }
                    ]
                },
            }
        },
    )
    mapping_in = {
        "sheetName": None,
        "headers": {"date": "When", "narration": "What", "debit": "Out", "credit": "In"},
        "dateOrder": "auto",
    }
    write_json("odd_headers.mapping.json", mapping_in)
    rows = [
        expected_row(t[0], t[1], None, t[3], t[4], None, source_row=2 + i)
        for i, t in enumerate(TX[:4])
    ]
    write_json(
        "odd_headers.expected.json",
        {
            "rows": rows,
            "meta": sheet_meta(
                1,
                "csv:generic",
                mapping_in,
                bankDetected=None,
                openingBalance=None,
                closingBalance=None,
                periodFrom=None,
                periodTo=None,
                accountNumber=None,
            ),
        },
    )


def make_month_first_csv() -> None:
    src = [
        ("2026-04-01", TX[0]),
        ("2026-04-13", TX[1]),
        ("2026-04-20", TX[3]),
    ]
    body = []
    for iso, t in src:
        y, m, d = iso.split("-")
        body.append(
            [
                f"{m}/{d}/{y}",
                t[1],
                t[4] if t[3] == "debit" else "",
                t[4] if t[3] == "credit" else "",
                t[5],
            ]
        )
    write_csv("month_first.csv", ["Date", "Description", "Debit", "Credit", "Balance"], body)
    mapping = {
        "sheetName": None,
        "headers": {
            "date": "Date",
            "narration": "Description",
            "debit": "Debit",
            "credit": "Credit",
            "balance": "Balance",
        },
        "dateOrder": "auto",
    }
    rows = [
        expected_row(iso, t[1], None, t[3], t[4], t[5], source_row=2 + i)
        for i, (iso, t) in enumerate(src)
    ]
    write_json(
        "month_first.expected.json",
        {
            "rows": rows,
            "meta": sheet_meta(
                1,
                "csv:generic",
                mapping,
                ["Dates in this file are month-first (MM/DD/YYYY); they were read that way."],
                bankDetected=None,
                openingBalance=None,
                closingBalance=None,
                periodFrom=None,
                periodTo=None,
                accountNumber=None,
            ),
        },
    )


def make_encrypted_xlsx() -> None:
    try:
        import msoffcrypto  # type: ignore[import-not-found,unused-ignore]
    except ImportError:
        print("msoffcrypto-tool not installed: keeping the committed encrypted.xlsx")
        return
    wb = openpyxl.Workbook()
    ws = wb.active
    assert ws is not None
    ws.append(["Date", "Narration", "Debit", "Credit"])
    ws.append([datetime(2026, 4, 1), TX[0][1], 18500.0, None])
    plain = io.BytesIO()
    wb.save(plain)
    plain.seek(0)
    with (OUT / "encrypted.xlsx").open("wb") as out:
        msoffcrypto.OfficeFile(plain).encrypt("test1234", out)


def main() -> None:
    make_separate_drcr()
    make_single_amount()
    make_multiline()
    make_newest_first()
    make_encrypted()
    make_image_only()
    make_unreadable_amount()
    make_auto_drcr_xlsx()
    make_float_noise_xlsx()
    make_multi_sheet_xlsx()
    make_xls()
    make_signed_csv()
    make_odd_headers_csv()
    make_month_first_csv()
    make_encrypted_xlsx()
    print("generated into", OUT)


if __name__ == "__main__":
    main()
