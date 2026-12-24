"""The GSTR-2B pipeline behind `POST /v1/extract/gstr2b` (T-1904).

Reads the portal's Excel workbook (B2B, B2BA, B2B-CDNR, B2B-CDNRA) into one typed row per
supplier document. Extraction only: no GSTIN checksum, no period check, no matching, no
tenant or ledger knowledge (those are Node's, T-1905). Stateless. Logs carry the correlation id,
counts and timings, never cell values.
"""

from __future__ import annotations

import logging
import re
import time
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from app.errors import ParserError
from app.extractors.cell_values import (
    CellError,
    amount_from_cell,
    cell_text,
    date_from_cell,
    is_empty,
)
from app.extractors.spreadsheet import _open_xlsx, _Sheet  # shared, hardened xlsx opener
from app.gstr2b.sheets import (
    Cells,
    Section,
    SheetHeader,
    locate_header,
    norm_header,
    section_for_sheet,
)
from app.models import (
    ExtractGstr2bRequest,
    ExtractGstr2bResponse,
    Gstr2bExtractedRow,
    Gstr2bMeta,
    Gstr2bWarning,
)
from app.normalise import format_money
from app.storage import resolve_storage_path

logger = logging.getLogger("parser.gstr2b")

_META_SCAN_ROWS = 25
_MONEY_ROLES = ("taxable", "igst", "cgst", "sgst", "cess")
_MONTHS = {
    m: i + 1
    for i, m in enumerate(
        ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
    )
}

#: GST state codes by name (normalised). Static reference data, used only to read a
#: "Place of supply" cell that holds a name instead of "27-Maharashtra".
_STATE_CODES: dict[str, str] = {
    "jammuandkashmir": "01",
    "himachalpradesh": "02",
    "punjab": "03",
    "chandigarh": "04",
    "uttarakhand": "05",
    "haryana": "06",
    "delhi": "07",
    "rajasthan": "08",
    "uttarpradesh": "09",
    "bihar": "10",
    "sikkim": "11",
    "arunachalpradesh": "12",
    "nagaland": "13",
    "manipur": "14",
    "mizoram": "15",
    "tripura": "16",
    "meghalaya": "17",
    "assam": "18",
    "westbengal": "19",
    "jharkhand": "20",
    "odisha": "21",
    "chhattisgarh": "22",
    "madhyapradesh": "23",
    "gujarat": "24",
    "dadraandnagarhavelianddamananddiu": "26",
    "daman": "26",
    "maharashtra": "27",
    "karnataka": "29",
    "goa": "30",
    "lakshadweep": "31",
    "kerala": "32",
    "tamilnadu": "33",
    "puducherry": "34",
    "andamanandnicobarislands": "35",
    "telangana": "36",
    "andhrapradesh": "37",
    "ladakh": "38",
    "otherterritory": "97",
}


@dataclass
class _Doc:
    row: Gstr2bExtractedRow
    values: dict[str, Decimal]


def _warn(
    warnings: list[Gstr2bWarning], code: str, sheet: str, row: int | None, detail: str
) -> None:
    warnings.append(
        Gstr2bWarning.model_validate({"code": code, "sheet": sheet, "row": row, "detail": detail})
    )


def _text(cells: Cells, col: int | None) -> str:
    if col is None or col >= len(cells):
        return ""
    return cell_text(cells[col]).strip()


def _yes(text: str) -> bool:
    return text.strip().lower() in {"y", "yes", "true", "1"}


def place_of_supply(text: str) -> str | None:
    """ "27-Maharashtra" -> "27"; a bare state name -> its code; otherwise None."""
    stripped = text.strip()
    match = re.match(r"^(\d{1,2})\b", stripped)
    if match:
        return match.group(1).zfill(2)
    return _STATE_CODES.get(re.sub(r"[^a-z]+", "", stripped.lower()))


def month_period(value: object, epoch: date) -> str | None:
    """A GSTR-1 period cell ("092024", "Sep-24", "September 2024", a date) -> "MMYYYY"."""
    if is_empty(value):
        return None
    if isinstance(value, date):
        return f"{value.month:02d}{value.year}"
    text = cell_text(value).strip()
    m = re.match(r"^(\d{2})[-/ ]?(\d{4})$", text)
    if m and 1 <= int(m.group(1)) <= 12:
        return f"{m.group(1)}{m.group(2)}"
    m = re.match(r"^([A-Za-z]{3})[A-Za-z]*[-/ ,]*(\d{2}|\d{4})$", text)
    if m and m.group(1).lower() in _MONTHS:
        year = int(m.group(2))
        year += 2000 if year < 100 else 0
        return f"{_MONTHS[m.group(1).lower()]:02d}{year}"
    parsed = date_from_cell(value, epoch, "DMY")
    return None if parsed is None else f"{parsed.value.month:02d}{parsed.value.year}"


def _doc_type(section: Section, note_type: str) -> str:
    if section in ("b2b", "b2ba"):
        return "invoice"
    return "debit_note" if note_type.lower().startswith("debit") else "credit_note"


def _read_sheet(
    sheet: _Sheet,
    section: Section,
    header: SheetHeader,
    docs: dict[tuple[str, ...], _Doc],
    poisoned: set[tuple[str, ...]],
    warnings: list[Gstr2bWarning],
) -> None:
    name = sheet.name or ""
    cols = header.columns
    for row_no, cells in sheet.rows[header.last_index + 1 :]:
        if all(is_empty(c) for c in cells):
            continue
        gstin = _text(cells, cols.get("supplier_gstin")).upper().replace(" ", "")
        number = _text(cells, cols.get("doc_number"))
        if not gstin or not number:
            _warn(
                warnings, "ROW_SKIPPED", name, row_no, "Supplier GSTIN or document number missing."
            )
            continue
        doc_date = None
        if "doc_date" in cols and cols["doc_date"] < len(cells):
            doc_date = date_from_cell(cells[cols["doc_date"]], sheet.epoch, "DMY")
        if doc_date is None:
            _warn(warnings, "DATE_UNREADABLE", name, row_no, "Document date could not be read.")
            continue
        orig_number = _text(cells, cols.get("original_doc_number")) or None
        orig_date = None
        if "original_doc_date" in cols and cols["original_doc_date"] < len(cells):
            od = date_from_cell(cells[cols["original_doc_date"]], sheet.epoch, "DMY")
            orig_date = od.value.isoformat() if od else None
        note_type = _text(cells, cols.get("note_type"))
        doc_type = _doc_type(section, note_type)
        key = (section, gstin, number, doc_date.value.isoformat(), doc_type, orig_number or "")

        amounts: dict[str, Decimal] = {}
        bad: str | None = None
        for role in ("invoice_value", *_MONEY_ROLES):
            col = cols.get(role)
            if col is None or col >= len(cells):
                amounts[role] = Decimal("0")
                continue
            try:
                amt = amount_from_cell(cells[col])
            except CellError as exc:
                bad = f"{role}: {exc}"
                break
            if amt is None:
                amounts[role] = Decimal("0")
            else:
                amounts[role] = -amt.magnitude if amt.negative else amt.magnitude
        if bad is not None:
            _warn(warnings, "AMOUNT_UNREADABLE", name, row_no, bad)
            poisoned.add(key)
            continue

        existing = docs.get(key)
        if existing is not None:
            for role in _MONEY_ROLES:
                existing.values[role] += amounts[role]
            continue

        itc_text = _text(cells, cols.get("itc_available"))
        reason = _text(cells, cols.get("itc_reason")) or None
        filing = None
        if "supplier_filing_date" in cols and cols["supplier_filing_date"] < len(cells):
            fd = date_from_cell(cells[cols["supplier_filing_date"]], sheet.epoch, "DMY")
            filing = fd.value.isoformat() if fd else None
        period = (
            month_period(cells[cols["supplier_period"]], sheet.epoch)
            if "supplier_period" in cols and cols["supplier_period"] < len(cells)
            else None
        )
        row = Gstr2bExtractedRow.model_validate(
            {
                "section": section,
                "docType": doc_type,
                "supplierGstin": gstin,
                "supplierName": _text(cells, cols.get("supplier_name")) or None,
                "docNumber": number,
                "docDate": doc_date.value.isoformat(),
                "originalDocNumber": orig_number,
                "originalDocDate": orig_date,
                "placeOfSupply": place_of_supply(_text(cells, cols.get("place_of_supply"))),
                "reverseCharge": _yes(_text(cells, cols.get("reverse_charge"))),
                # A blank ITC cell is read as available; any other non-"Yes" text is not.
                "itcAvailable": itc_text == "" or _yes(itc_text),
                "itcUnavailableReason": reason,
                "invoiceType": (_text(cells, cols.get("invoice_type")) or note_type or None),
                "invoiceValue": "0.00",
                "taxable": "0.00",
                "igst": "0.00",
                "cgst": "0.00",
                "sgst": "0.00",
                "cess": "0.00",
                "supplierPeriod": period,
                "supplierFilingDate": filing,
                "sheetRow": row_no,
            }
        )
        # Invoice value is document-level (repeated on every rate row): keep the first.
        docs[key] = _Doc(row, amounts)


def _header_block(sheets: list[_Sheet]) -> tuple[str | None, str | None, str | None]:
    """GSTIN, return period (MMYYYY) and generation date from the label/value header block."""
    gstin: str | None = None
    period_text: str | None = None
    fy: str | None = None
    generated: str | None = None
    epoch = sheets[0].epoch if sheets else date(1899, 12, 30)
    for sheet in sheets:
        if section_for_sheet(sheet.name) is not None:
            continue  # data sheets: a "GSTIN" column header is not the taxpayer's GSTIN
        for _no, cells in sheet.rows[:_META_SCAN_ROWS]:
            for i, cell in enumerate(cells):
                label = norm_header(cell_text(cell))
                if not label or len(label) > 40:
                    continue
                value = next((c for c in cells[i + 1 :] if not is_empty(c)), None)
                if value is None:
                    continue
                if label == "gstin" and gstin is None:
                    gstin = cell_text(value).upper().replace(" ", "") or None
                elif label in ("returnperiod", "taxperiod") and period_text is None:
                    period_text = month_period(value, epoch) or cell_text(value)
                elif label == "financialyear" and fy is None:
                    fy = cell_text(value)
                elif label in ("dateofgeneration", "generatedon", "dateofgenerationofgstr2b"):
                    if generated is None:
                        parsed = date_from_cell(value, epoch, "DMY")
                        generated = parsed.value.isoformat() if parsed else None
    return gstin, _resolve_period(period_text, fy), generated


def _resolve_period(period: str | None, fy: str | None) -> str | None:
    """A bare month name ("September") plus a financial year ("2024-25") -> "092024"."""
    if period is None:
        return None
    if re.fullmatch(r"(0[1-9]|1[0-2])\d{4}", period):
        return period
    month = _MONTHS.get(period.strip()[:3].lower())
    match = re.match(r"^(\d{4})", (fy or "").strip())
    if month is None or match is None:
        return None
    start = int(match.group(1))
    return f"{month:02d}{start if month >= 4 else start + 1}"


def extract_gstr2b(request: ExtractGstr2bRequest, correlation_id: str) -> ExtractGstr2bResponse:
    started = time.monotonic()
    try:
        if request.file_path is None or request.file_type != "xlsx":
            raise ParserError(
                "UNSUPPORTED_FILE_TYPE",
                "GSTR-2B must be the Excel (.xlsx) workbook sent as a filePath.",
            )
        path = resolve_storage_path(request.file_path)
        workbook = _open_xlsx(path)

        docs: dict[tuple[str, ...], _Doc] = {}
        poisoned: set[tuple[str, ...]] = set()
        warnings: list[Gstr2bWarning] = []
        read: list[str] = []
        skipped: list[str] = []
        for sheet in workbook.sheets:
            section = section_for_sheet(sheet.name)
            name = sheet.name or ""
            if section is None:
                skipped.append(name)
                continue
            header = locate_header(sheet.rows)
            if header is None:
                skipped.append(name)
                _warn(warnings, "HEADER_NOT_FOUND", name, None, "No recognisable header row.")
                continue
            read.append(name)
            _read_sheet(sheet, section, header, docs, poisoned, warnings)
        if not read:
            raise ParserError(
                "NO_TRANSACTIONS_FOUND",
                "No GSTR-2B sheet (B2B, B2BA, B2B-CDNR, B2B-CDNRA) with a header was found.",
            )
        for key in poisoned:  # kept rate rows would understate the document: drop it whole
            docs.pop(key, None)
        rows: list[Gstr2bExtractedRow] = []
        for doc in docs.values():
            v = doc.values
            rows.append(
                doc.row.model_copy(
                    update={
                        "invoice_value": format_money(v["invoice_value"]),
                        "taxable": format_money(v["taxable"]),
                        "igst": format_money(v["igst"]),
                        "cgst": format_money(v["cgst"]),
                        "sgst": format_money(v["sgst"]),
                        "cess": format_money(v["cess"]),
                    }
                )
            )
        gstin, period, generated = _header_block(workbook.sheets)
        response = ExtractGstr2bResponse(
            meta=Gstr2bMeta(
                gstin=gstin,
                return_period=period,
                generated_on=generated,
                sheets_read=read,
                sheets_skipped=skipped,
                row_count=len(rows),
                warnings=warnings,
            ),
            rows=rows,
        )
    except ParserError as exc:
        logger.info(
            "extract_gstr2b failed correlation_id=%s code=%s elapsed_ms=%d",
            correlation_id,
            exc.code,
            int((time.monotonic() - started) * 1000),
        )
        raise
    logger.info(
        "extract_gstr2b ok correlation_id=%s sheets_read=%d row_count=%d warnings=%d elapsed_ms=%d",
        correlation_id,
        len(response.meta.sheets_read),
        len(response.rows),
        len(response.meta.warnings),
        int((time.monotonic() - started) * 1000),
    )
    return response
