"""Sheet recognition and header location for the GSTR-2B portal workbook (T-1904 D2).

Pure helpers over already-read cell grids. Sheets are matched by name (case-insensitive,
spaces and hyphens ignored); columns are matched by normalised header text, never by
position, because the portal shifts rows and columns between versions.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Literal

from app.extractors.cell_values import cell_text

Section = Literal["b2b", "b2ba", "cdnr", "cdnra"]
Cells = list[Any]

_HEADER_SCAN_ROWS = 40

#: normalised sheet name -> section
_SHEET_SECTIONS: dict[str, Section] = {
    "b2b": "b2b",
    "b2ba": "b2ba",
    "b2bcdnr": "cdnr",
    "cdnr": "cdnr",
    "b2bcdnra": "cdnra",
    "cdnra": "cdnra",
}

_RS_TOKEN = re.compile(r"(?<![a-z])rs\.?(?![a-z])")
_NON_ALNUM = re.compile(r"[^a-z0-9]+")


def norm_header(text: str) -> str:
    """Lower-case, alphanumerics only, with the rupee sign and an "Rs" token dropped."""
    lowered = text.lower().replace("₹", " ")
    lowered = _RS_TOKEN.sub(" ", lowered)
    return _NON_ALNUM.sub("", lowered)


def section_for_sheet(name: str | None) -> Section | None:
    if name is None:
        return None
    return _SHEET_SECTIONS.get(_NON_ALNUM.sub("", name.lower()))


#: normalised header text -> logical role
_ROLES: dict[str, str] = {
    "gstinofsupplier": "supplier_gstin",
    "supplieringstin": "supplier_gstin",
    "gstin": "supplier_gstin",
    "tradelegalname": "supplier_name",
    "tradename": "supplier_name",
    "legalname": "supplier_name",
    "invoicenumber": "doc_number",
    "invoiceno": "doc_number",
    "notenumber": "doc_number",
    "noteno": "doc_number",
    "notedocumentnumber": "doc_number",
    "invoicetype": "invoice_type",
    "notesupplytype": "invoice_type",
    "notetype": "note_type",
    "documenttype": "note_type",
    "invoicedate": "doc_date",
    "notedate": "doc_date",
    "invoicevalue": "invoice_value",
    "notevalue": "invoice_value",
    "placeofsupply": "place_of_supply",
    "supplyattractreversecharge": "reverse_charge",
    "reversecharge": "reverse_charge",
    "taxablevalue": "taxable",
    "integratedtax": "igst",
    "centraltax": "cgst",
    "stateuttax": "sgst",
    "statetax": "sgst",
    "cess": "cess",
    "gstr1iffgstr5period": "supplier_period",
    "gstr1period": "supplier_period",
    "gstr1iffgstr5filingdate": "supplier_filing_date",
    "gstr1filingdate": "supplier_filing_date",
    "itcavailability": "itc_available",
    "reason": "itc_reason",
}

#: roles that, in an amendment sheet, may refer to the ORIGINAL document
_ORIGINAL_CAPABLE = {"doc_number": "original_doc_number", "doc_date": "original_doc_date"}
_ORIGINAL_ONLY = {
    "originalinvoicenumber": "original_doc_number",
    "originalnotenumber": "original_doc_number",
    "originalinvoicedate": "original_doc_date",
    "originalnotedate": "original_doc_date",
}

REQUIRED_ROLES = ("supplier_gstin", "doc_number", "doc_date")


def _role_for(label: str, group: str) -> str | None:
    key = norm_header(label)
    if not key:
        return None
    if key in _ORIGINAL_ONLY:
        return _ORIGINAL_ONLY[key]
    role = _ROLES.get(key)
    if role is None:
        return None
    if role in _ORIGINAL_CAPABLE and "original" in norm_header(group):
        return _ORIGINAL_CAPABLE[role]
    return role


@dataclass(frozen=True)
class SheetHeader:
    #: position (index) in the sheet's row list of the LAST header row
    last_index: int
    #: logical role -> column index. First column wins when a role repeats.
    columns: dict[str, int]


def _group_labels(upper: Cells, width: int) -> list[str]:
    """Forward-fill the upper header row across a merged group ("Original Invoice Details")."""
    out: list[str] = []
    current = ""
    for i in range(width):
        text = cell_text(upper[i]) if i < len(upper) else ""
        if text:
            current = text
        out.append(current)
    return out


def _columns_for(upper: Cells, lower: Cells | None) -> dict[str, int]:
    width = max(len(upper), len(lower) if lower is not None else 0)
    groups = _group_labels(upper, width)
    columns: dict[str, int] = {}
    for i in range(width):
        up = cell_text(upper[i]) if i < len(upper) else ""
        low = cell_text(lower[i]) if lower is not None and i < len(lower) else ""
        role = None
        if low:
            role = _role_for(low, groups[i])
        if role is None and up:
            role = _role_for(up, up)
        if role is not None and role not in columns:
            columns[role] = i
    return columns


def locate_header(rows: list[tuple[int, Cells]]) -> SheetHeader | None:
    """Find the header (one or two rows) by text. None when no row looks like one."""
    limit = min(len(rows), _HEADER_SCAN_ROWS)
    for idx in range(limit):
        upper = rows[idx][1]
        single = _columns_for(upper, None)
        if "supplier_gstin" not in single:
            continue
        # Try the next row as the sub-header row of a two-row header.
        if idx + 1 < len(rows):
            both = _columns_for(upper, rows[idx + 1][1])
            if all(r in both for r in REQUIRED_ROLES) and len(both) > len(single):
                return SheetHeader(idx + 1, both)
        if all(r in single for r in REQUIRED_ROLES):
            return SheetHeader(idx, single)
    return None
