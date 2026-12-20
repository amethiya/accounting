"""Generate the SYNTHETIC GSTR-2B workbook (T-1904 D6). No real taxpayer data.

    python make_fixture.py [--out FILE] [--offset N] [--bad-amount] [--no-sheets]

--offset N      moves the whole header block and tables down N rows (header-shift check)
--bad-amount    puts unreadable text in one amount cell
--no-sheets     writes a workbook with no recognised GSTR-2B sheet
All names, GSTINs and numbers are invented.
"""

from __future__ import annotations

import argparse
from datetime import datetime
from pathlib import Path

import openpyxl

SUPPLIER_A = ("27AAAAA0000A1Z5", "Alpha Traders Pvt Ltd")
SUPPLIER_B = ("29BBBBB1111B1Z6", "Beta Supplies LLP")
SUPPLIER_C = ("24CCCCC2222C1Z7", "Gamma Metals")


def _table(ws, top, doc_kind, amended):  # type: ignore[no-untyped-def]
    """Two-row portal-style header starting at row `top`; returns the first data row."""
    num = "Note number" if doc_kind == "note" else "Invoice number"
    date_ = "Note date" if doc_kind == "note" else "Invoice Date"
    val = "Note Value (₹)" if doc_kind == "note" else "Invoice Value(₹)"
    typ = "Note type" if doc_kind == "note" else "Invoice type"
    upper = ["GSTIN of supplier", "Trade/Legal name"]
    lower = [None, None]
    if amended:
        upper += ["Original details", None, "Revised details", None, None, None]
        lower += [num, date_, num, typ, date_, val]
    else:
        upper += [("Note details" if doc_kind == "note" else "Invoice details"), None, None, None]
        lower += [num, typ, date_, val]
    upper += ["Place of supply", "Supply Attract Reverse Charge", "Taxable Value (₹)"]
    upper += ["Tax Amount", None, None, None]
    lower += [None, None, None, "Integrated Tax(₹)", "Central Tax(₹)", "State/UT Tax(₹)", "Cess(₹)"]
    upper += [
        "GSTR-1/IFF/GSTR-5 Period",
        "GSTR-1/IFF/GSTR-5 Filing Date",
        "ITC Availability",
        "Reason",
        "Applicable % of Tax Rate",
        "Source",
        "IRN",
        "IRN Date",
    ]
    lower += [None] * 8
    for i, (u, lo) in enumerate(zip(upper, lower, strict=True), 1):
        ws.cell(top, i, u)
        ws.cell(top + 1, i, lo)
    return top + 2


def _rows(ws, first, rows):  # type: ignore[no-untyped-def]
    for r, row in enumerate(rows, first):
        for c, v in enumerate(row, 1):
            ws.cell(r, c, v)


def build(path: Path, offset: int = 0, bad_amount: bool = False, no_sheets: bool = False) -> None:
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    ws = wb.create_sheet("Read me")
    ws.cell(1, 1, "Goods and Services Tax - GSTR-2B (synthetic test data)")
    if no_sheets:
        wb.create_sheet("Summary").cell(1, 1, "nothing here")
        wb.save(path)
        return

    summary = wb.create_sheet("GSTR-2B")
    base = 2 + offset
    summary.cell(base, 1, "GSTIN")
    summary.cell(base, 3, "27ZZZZZ9999Z1Z1")
    summary.cell(base + 1, 1, "Legal name")
    summary.cell(base + 1, 3, "Synthetic Test Buyer Pvt Ltd")
    summary.cell(base + 2, 1, "Financial Year")
    summary.cell(base + 2, 3, "2024-25")
    summary.cell(base + 3, 1, "Tax Period")
    summary.cell(base + 3, 3, "September")
    summary.cell(base + 4, 1, "Date of generation")
    summary.cell(base + 4, 3, datetime(2024, 10, 14))

    top = 5 + offset
    b2b = wb.create_sheet("B2B")
    first = _table(b2b, top, "invoice", False)
    amount = "n/a" if bad_amount else 1000.0
    _rows(
        b2b,
        first,
        [
            # multi-rate invoice: two rows, same document
            [
                *SUPPLIER_A,
                "INV-001",
                "Regular",
                "05-09-2024",
                2360.00,
                "27-Maharashtra",
                "No",
                amount,
                0,
                90.0,
                90.0,
                0,
                "Sep-24",
                "11-10-2024",
                "Yes",
                None,
                18,
                "e-Invoice",
                "irn1",
                "05-09-2024",
            ],
            [
                *SUPPLIER_A,
                "INV-001",
                "Regular",
                "05-09-2024",
                2360.00,
                "27-Maharashtra",
                "No",
                1000.0,
                0,
                90.0,
                90.0,
                0,
                "Sep-24",
                "11-10-2024",
                "Yes",
                None,
                18,
                "e-Invoice",
                "irn1",
                "05-09-2024",
            ],
            [
                *SUPPLIER_B,
                "B/77",
                "Regular",
                datetime(2024, 9, 12),
                1180.00,
                "Karnataka",
                "Yes",
                1000.0,
                180.0,
                0,
                0,
                0,
                "092024",
                datetime(2024, 10, 9),
                "No",
                "Rule 38 - blocked credit",
                18,
                "GSTR-1",
                None,
                None,
            ],
        ],
    )

    b2ba = wb.create_sheet("B2BA")
    first = _table(b2ba, top, "invoice", True)
    _rows(
        b2ba,
        first,
        [
            [
                *SUPPLIER_C,
                "INV-OLD-9",
                "01-08-2024",
                "INV-NEW-9",
                "Regular",
                "01-08-2024",
                590.0,
                "24-Gujarat",
                "No",
                500.0,
                0,
                45.0,
                45.0,
                0,
                "Aug-24",
                "10-09-2024",
                "Yes",
                None,
                18,
                "GSTR-1",
                None,
                None,
            ],
        ],
    )

    cdnr = wb.create_sheet("B2B-CDNR")
    first = _table(cdnr, top, "note", False)
    _rows(
        cdnr,
        first,
        [
            [
                *SUPPLIER_B,
                "CN-5",
                "Credit Note",
                "20-09-2024",
                118.0,
                "29-Karnataka",
                "No",
                100.0,
                18.0,
                0,
                0,
                0,
                "Sep-24",
                "11-10-2024",
                "Yes",
                None,
                18,
                "GSTR-1",
                None,
                None,
            ],
        ],
    )

    wb.create_sheet("ISD").cell(1, 1, "ISD credits (not read)")
    wb.save(path)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(Path(__file__).with_name("gstr2b_sample.xlsx")))
    ap.add_argument("--offset", type=int, default=0)
    ap.add_argument("--bad-amount", action="store_true")
    ap.add_argument("--no-sheets", action="store_true")
    a = ap.parse_args()
    build(Path(a.out), a.offset, a.bad_amount, a.no_sheets)
