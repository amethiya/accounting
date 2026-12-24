"""Excel (.xlsx, .xls) and CSV statement extractor.

One generic, layout-agnostic reader: find the header row, map columns by header text,
build rows, normalise dates and amounts, then read the counterparty from each narration
with the same `app/narration.py` the PDF path uses.

The parser never guesses. When it cannot map the columns, or cannot tell a sign
convention or a date order, it raises a typed error (`COLUMN_MAPPING_REQUIRED`) whose
`details` show the candidate headers and sample rows, so the user can map once and Node
can remember the mapping. A row whose date or amount cannot be read exactly is skipped
with a warning, so Node's running-balance check flags the gap.
"""

from __future__ import annotations

import logging
import re
import zipfile
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Any, Literal

import openpyxl
import xlrd

from app.banks.generic_headers import (
    DATE_KINDS,
    Role,
    classify_label,
    is_closing_label,
    is_opening_label,
    is_total_label,
)
from app.config import STATEMENT_MAX_ROWS
from app.errors import ParserError, unreadable
from app.extractors.cell_values import (
    CellAmount,
    CellDate,
    CellError,
    amount_from_cell,
    cell_text,
    date_from_cell,
    is_empty,
)
from app.extractors.csv_reader import MAX_RAW_ROWS, read_csv
from app.models import (
    ColumnMapping,
    ColumnMappingDetails,
    ColumnMappingHeaders,
    ExtractStatementResponse,
    MappingCandidate,
    MappingSheetDetails,
    StatementMeta,
    StatementRow,
)
from app.narration import extract_counterparty
from app.normalise import format_money, join_lines, numeric_date_parts
from app.statement_meta import HeaderMeta, scan_header_lines

logger = logging.getLogger("parser.spreadsheet")

FileKind = Literal["xlsx", "xls", "csv"]
Cells = list[Any]

_HEADER_SCAN_ROWS = 50
_END_AFTER_EMPTY_ROWS = 3
_MAX_ZIP_UNCOMPRESSED = 200 * 1024 * 1024
_MAX_COLUMNS = 200
_DETAIL_SHEETS, _DETAIL_CANDIDATES, _DETAIL_COLUMNS, _DETAIL_SAMPLES, _DETAIL_CELL = (
    10,
    3,
    30,
    5,
    100,
)
_OLE_MAGIC = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
_DEBIT_WORDS = {"dr", "d", "debit", "withdrawal", "w"}
_CREDIT_WORDS = {"cr", "c", "credit", "deposit"}
_WORD = re.compile(r"[a-z]+")


# ------------------------------------------------------------------ data model


@dataclass
class _Sheet:
    name: str | None
    #: (1-based row / line number, cells). Blank rows are included so the table-end rule works.
    rows: list[tuple[int, Cells]]
    epoch: date = date(1899, 12, 30)


@dataclass
class _Workbook:
    sheets: list[_Sheet]
    warnings: list[str] = field(default_factory=list)


@dataclass
class _Columns:
    date: int
    narration: int
    reference: int | None = None
    debit: int | None = None
    credit: int | None = None
    amount: int | None = None
    dr_cr: int | None = None
    balance: int | None = None


@dataclass
class _Header:
    index: int  # position in sheet.rows
    row_no: int
    cols: _Columns
    texts: dict[str, str]  # role -> header text as found


@dataclass
class _Raw:
    sheet_ord: int
    sheet_label: str | None
    row_no: int
    when: CellDate
    narration: list[str]
    reference: str | None
    debit: Decimal | None = None
    credit: Decimal | None = None
    #: Signed or indicated single amount, resolved to a side in `_resolve_signs`.
    magnitude: Decimal | None = None
    negative: bool = False
    side: Literal["debit", "credit"] | None = None
    side_auto: bool = False
    balance: Decimal | None = None
    snapped: bool = False


class _NeedsMappingError(Exception):
    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


# --------------------------------------------------------------------- openers


def _open_xlsx(path: Path) -> _Workbook:
    head = path.read_bytes()[:8]
    if head == _OLE_MAGIC:
        if "EncryptedPackage".encode("utf-16-le") in path.read_bytes():
            raise ParserError(
                "SPREADSHEET_ENCRYPTED",
                "This workbook is password-protected. Remove the password in Excel and "
                "upload again.",
            )
        raise unreadable(
            logger, "xlsx_ole_not_encrypted", "The file is not a valid .xlsx workbook."
        )
    try:
        with zipfile.ZipFile(path) as archive:
            if sum(i.file_size for i in archive.infolist()) > _MAX_ZIP_UNCOMPRESSED:
                raise unreadable(
                    logger, "xlsx_zip_too_large", "The workbook is too large to read safely."
                )
    except zipfile.BadZipFile as exc:
        raise unreadable(
            logger, "xlsx_bad_zip", "The file is not a valid .xlsx workbook.", exc
        ) from exc

    workbook = _Workbook([])
    try:
        book = openpyxl.load_workbook(path, read_only=True, data_only=True)
        try:
            epoch = book.epoch.date()
            for ws in book.worksheets:  # chart sheets are not in .worksheets
                if ws.sheet_state != "visible":
                    workbook.warnings.append(f"Sheet '{ws.title}' skipped — it is hidden.")
                    continue
                rows: list[tuple[int, Cells]] = []
                for number, values in enumerate(ws.iter_rows(min_row=1, values_only=True), 1):
                    rows.append((number, list(values[:_MAX_COLUMNS])))
                    if len(rows) > MAX_RAW_ROWS:
                        raise ParserError("TOO_MANY_ROWS", "The sheet has too many rows.")
                workbook.sheets.append(_Sheet(ws.title, rows, epoch))
        finally:
            book.close()
    except ParserError:
        raise
    except Exception as exc:
        raise unreadable(
            logger, "xlsx_openpyxl_read", "The workbook could not be read.", exc
        ) from exc
    return workbook


def _open_xls(path: Path) -> _Workbook:
    if path.read_bytes()[:8] != _OLE_MAGIC:
        raise unreadable(logger, "xls_not_ole", "The file is not a valid .xls workbook.")
    workbook = _Workbook([])
    try:
        book = xlrd.open_workbook(str(path), on_demand=True)
    except xlrd.XLRDError as exc:
        if "encrypt" in str(exc).lower():
            raise ParserError(
                "SPREADSHEET_ENCRYPTED",
                "This workbook is password-protected. Remove the password in Excel and "
                "upload again.",
            ) from exc
        raise unreadable(logger, "xls_xlrd_open", "The workbook could not be read.", exc) from exc
    except Exception as exc:
        raise unreadable(logger, "xls_open", "The workbook could not be read.", exc) from exc
    try:
        epoch = date(1904, 1, 1) if book.datemode == 1 else date(1899, 12, 30)
        for sheet in book.sheets():
            if sheet.visibility != 0:
                workbook.warnings.append(f"Sheet '{sheet.name}' skipped — it is hidden.")
                continue
            rows: list[tuple[int, Cells]] = []
            for r in range(sheet.nrows):
                cells: Cells = []
                for cell in sheet.row(r)[:_MAX_COLUMNS]:
                    cells.append(_xls_value(cell, book.datemode))
                rows.append((r + 1, cells))
                if len(rows) > MAX_RAW_ROWS:
                    raise ParserError("TOO_MANY_ROWS", "The sheet has too many rows.")
            workbook.sheets.append(_Sheet(sheet.name, rows, epoch))
    except ParserError:
        raise
    except Exception as exc:
        raise unreadable(logger, "xls_read", "The workbook could not be read.", exc) from exc
    finally:
        book.release_resources()
    return workbook


def _xls_value(cell: Any, datemode: int) -> Any:
    if cell.ctype in (xlrd.XL_CELL_EMPTY, xlrd.XL_CELL_BLANK, xlrd.XL_CELL_ERROR):
        return None
    if cell.ctype == xlrd.XL_CELL_DATE:
        return xlrd.xldate.xldate_as_datetime(cell.value, datemode)
    if cell.ctype == xlrd.XL_CELL_BOOLEAN:
        return bool(cell.value)
    return cell.value


def _open_csv(path: Path) -> _Workbook:
    rows, warnings = read_csv(path)
    return _Workbook([_Sheet(None, [(n, list(c[:_MAX_COLUMNS])) for n, c in rows])], warnings)


# ---------------------------------------------------------------- header logic


def _norm(text: str) -> str:
    return " ".join(text.split()).casefold()


def _non_empty_rows(sheet: _Sheet, limit: int) -> list[tuple[int, int, Cells]]:
    """(index, row_no, cells) of the first `limit` non-empty rows."""
    found: list[tuple[int, int, Cells]] = []
    for index, (row_no, cells) in enumerate(sheet.rows):
        if any(not is_empty(c) for c in cells):
            found.append((index, row_no, cells))
            if len(found) >= limit:
                break
    return found


def _recognise(cells: Cells) -> tuple[int, dict[Role, int], dict[str, str]]:
    """(score, role -> column, role -> header text) for a candidate header row."""
    score = 0
    by_role: dict[Role, int] = {}
    texts: dict[str, str] = {}
    best_rank = len(DATE_KINDS)
    for col, value in enumerate(cells):
        text = cell_text(value)
        hit = classify_label(text) if text else None
        if hit is None:
            continue
        score += 1
        role, kind = hit
        if role == "date":
            rank = DATE_KINDS.index(kind) if kind in DATE_KINDS else len(DATE_KINDS)
            if rank < best_rank:
                best_rank = rank
                by_role["date"], texts["date"] = col, " ".join(text.split())
        elif role not in by_role:
            by_role[role], texts[role] = col, " ".join(text.split())
    return score, by_role, texts


def _qualifies(by_role: dict[Role, int]) -> bool:
    return (
        "date" in by_role
        and "narration" in by_role
        and bool({"debit", "credit", "amount"} & by_role.keys())
    )


def _columns_from_roles(by_role: dict[Role, int]) -> _Columns:
    return _Columns(
        date=by_role["date"],
        narration=by_role["narration"],
        reference=by_role.get("reference"),
        debit=by_role.get("debit"),
        credit=by_role.get("credit"),
        amount=by_role.get("amount") if not {"debit", "credit"} & by_role.keys() else None,
        dr_cr=by_role.get("indicator") if not {"debit", "credit"} & by_role.keys() else None,
        balance=by_role.get("balance"),
    )


def _auto_header(sheet: _Sheet) -> _Header | None | Literal["ambiguous"]:
    candidates: list[tuple[int, _Header]] = []
    for index, row_no, cells in _non_empty_rows(sheet, _HEADER_SCAN_ROWS):
        score, by_role, texts = _recognise(cells)
        if _qualifies(by_role):
            candidates.append((score, _Header(index, row_no, _columns_from_roles(by_role), texts)))
    if not candidates:
        return None
    top = max(score for score, _ in candidates)
    best = [h for score, h in candidates if score == top]
    signature = {tuple(sorted(h.texts.items())) for h in best}
    return best[0] if len(signature) == 1 else "ambiguous"


def _mapped_header(sheet: _Sheet, mapping: ColumnMapping) -> _Header | None:
    wanted = mapping.headers.model_dump(exclude_none=True)
    for index, row_no, cells in _non_empty_rows(sheet, _HEADER_SCAN_ROWS):
        lookup: dict[str, int] = {}
        for col, value in enumerate(cells):
            text = cell_text(value)
            if text:
                lookup.setdefault(_norm(text), col)
        if all(_norm(label) in lookup for label in wanted.values()):
            col_of = {role: lookup[_norm(label)] for role, label in wanted.items()}
            return _Header(
                index,
                row_no,
                _Columns(
                    date=col_of["date"],
                    narration=col_of["narration"],
                    reference=col_of.get("reference"),
                    debit=col_of.get("debit"),
                    credit=col_of.get("credit"),
                    amount=col_of.get("amount"),
                    dr_cr=col_of.get("dr_cr"),
                    balance=col_of.get("balance"),
                ),
                {
                    ("indicator" if r == "dr_cr" else r): " ".join(cell_text(cells[c]).split())
                    for r, c in col_of.items()
                },
            )
    return None


def _trim(text: str) -> str:
    return text[:_DETAIL_CELL]


def _details(sheets: list[_Sheet]) -> ColumnMappingDetails:
    """What the parser saw, bounded: <=10 sheets, 3 candidates, 30 columns, 5 sample rows."""
    out: list[MappingSheetDetails] = []
    for sheet in sheets[:_DETAIL_SHEETS]:
        scored: list[tuple[int, int, int, int, Cells]] = []
        for index, row_no, cells in _non_empty_rows(sheet, _HEADER_SCAN_ROWS):
            texts = [cell_text(c) for c in cells]
            filled = [t for t in texts if t]
            if len(filled) < 3:
                continue
            score = sum(1 for t in filled if classify_label(t))
            texty = sum(1 for t in filled if not _looks_numeric(t))
            scored.append((score, texty, index, row_no, cells))
        scored.sort(key=lambda s: (-s[0], -s[1], s[2]))
        top = scored[:_DETAIL_CANDIDATES]

        def strings(cells: Cells) -> list[str]:
            trimmed = [_trim(cell_text(c)) for c in cells[:_DETAIL_COLUMNS]]
            while trimmed and not trimmed[-1]:
                trimmed.pop()
            return trimmed

        samples: list[list[str]] = []
        if top:
            best_index = top[0][2]
            width = len(strings(top[0][4]))
            for _no, cells in sheet.rows[best_index + 1 :]:
                if any(not is_empty(c) for c in cells):
                    sample = strings(cells)
                    samples.append(sample + [""] * (width - len(sample)))
                    if len(samples) >= _DETAIL_SAMPLES:
                        break
        out.append(
            MappingSheetDetails(
                name=sheet.name,
                candidates=[
                    MappingCandidate(header_row=row_no, headers=strings(cells))
                    for _s, _t, _i, row_no, cells in top
                ],
                sample_rows=samples,
            )
        )
    return ColumnMappingDetails(sheets=out)


def _looks_numeric(text: str) -> bool:
    return bool(re.fullmatch(r"[\d.,\-()/: ]+", text))


# ------------------------------------------------------------------ table walk


@dataclass
class _TableRow:
    row_no: int
    cells: Cells
    kind: Literal["data", "opening"]


def _sheet_label(sheet: _Sheet) -> str:
    return f"Sheet {sheet.name}" if sheet.name is not None else "CSV"


def _where(sheet_name: str | None, row_no: int) -> str:
    return f"Sheet {sheet_name} row {row_no}" if sheet_name is not None else f"CSV line {row_no}"


def _cell(cells: Cells, col: int | None) -> Any:
    return cells[col] if col is not None and col < len(cells) else None


def _walk_table(sheet: _Sheet, header: _Header, closing_sink: list[Decimal]) -> list[_TableRow]:
    """Rows under the header until the table ends (3 blank rows, or a closing/total row)."""
    out: list[_TableRow] = []
    blank_run = 0
    for _row_no, cells in sheet.rows[header.index + 1 :]:
        if all(is_empty(c) for c in cells):
            blank_run += 1
            if blank_run >= _END_AFTER_EMPTY_ROWS:
                break
            continue
        blank_run = 0
        first = next(cell_text(c) for c in cells if not is_empty(c))
        narration = cell_text(_cell(cells, header.cols.narration))
        if is_opening_label(first) or is_opening_label(narration):
            out.append(_TableRow(_row_no, cells, "opening"))
            continue
        if is_closing_label(first) or is_closing_label(narration) or is_total_label(first):
            is_total = is_total_label(first) and not is_closing_label(first)
            value = _single_number(cells, header, balance_only=is_total)
            if value is not None:
                closing_sink.append(value)
            break
        out.append(_TableRow(_row_no, cells, "data"))
    return out


def _single_number(cells: Cells, header: _Header, balance_only: bool = False) -> Decimal | None:
    """The single balance value a label row carries, or None if zero or several."""
    balance_cell = _cell(cells, header.cols.balance)
    candidates: list[Any] = []
    if not is_empty(balance_cell):
        candidates = [balance_cell]
    elif not balance_only:
        for i, value in enumerate(cells):
            if i in (header.cols.date, header.cols.narration) or is_empty(value):
                continue
            if isinstance(value, int | float) and not isinstance(value, bool):
                candidates.append(value)
            elif isinstance(value, str) and re.search(r"\d", value):
                candidates.append(value)
    if len(candidates) != 1:
        return None
    try:
        amount = amount_from_cell(candidates[0])
    except CellError:
        return None
    if amount is None:
        return None
    return -amount.magnitude if amount.negative or amount.suffix == "Dr" else amount.magnitude


# -------------------------------------------------------------------- building


def _resolve_date_order(
    rows: list[_TableRow], header: _Header, mapping_order: str
) -> tuple[str, str | None]:
    """The text-date order to apply to one sheet, plus an optional warning."""
    if mapping_order != "auto":
        return mapping_order, None
    first_over = second_over = False
    for row in rows:
        value = _cell(row.cells, header.cols.date)
        if isinstance(value, str):
            parts = numeric_date_parts(value)
            if parts is not None:
                first_over |= parts[0] > 12
                second_over |= parts[1] > 12
    if first_over and second_over:
        raise _NeedsMappingError("date order ambiguous")
    if second_over and not first_over:
        return "MDY", "Dates in this file are month-first (MM/DD/YYYY); they were read that way."
    return "auto", None


def _side_from_word(text: str) -> Literal["debit", "credit"] | None:
    words = set(_WORD.findall(text.lower()))
    is_debit, is_credit = bool(words & _DEBIT_WORDS), bool(words & _CREDIT_WORDS)
    if is_debit == is_credit:
        return None
    return "debit" if is_debit else "credit"


def _build_raw(
    sheet: _Sheet,
    sheet_ord: int,
    header: _Header,
    rows: list[_TableRow],
    order: str,
    warnings: list[str],
    opening_sink: list[Decimal],
) -> list[_Raw]:
    label = sheet.name
    cols = header.cols
    raws: list[_Raw] = []
    last: _Raw | None = None
    empty_amount_seen = False

    def skip(row_no: int, reason: str) -> None:
        warnings.append(f"{_where(label, row_no)} skipped — {reason}")

    for row in rows:
        cells = row.cells
        if row.kind == "opening":
            value = _single_number(cells, header)
            if value is not None and not opening_sink:
                opening_sink.append(value)
            last = None
            continue

        date_value = _cell(cells, cols.date)
        narration = cell_text(_cell(cells, cols.narration))
        amount_cells = [_cell(cells, c) for c in (cols.debit, cols.credit, cols.amount)]
        amounts_blank = all(is_empty(v) for v in amount_cells)

        if is_empty(date_value):
            if amounts_blank and narration and last is not None:
                last.narration.append(narration)  # a wrapped narration on the next row
            elif not amounts_blank:
                skip(row.row_no, "date unreadable")
                last = None
            continue

        when = date_from_cell(date_value, sheet.epoch, order)
        if when is None:
            skip(row.row_no, "date unreadable")
            last = None
            continue
        if not narration:
            skip(row.row_no, "narration missing")
            last = None
            continue

        raw = _Raw(
            sheet_ord=sheet_ord,
            sheet_label=label,
            row_no=row.row_no,
            when=when,
            narration=[narration],
            reference=cell_text(_cell(cells, cols.reference)) or None,
        )
        try:
            _read_amounts(raw, cells, cols)
        except CellError as exc:
            skip(row.row_no, str(exc))
            last = None
            continue
        if raw.debit is None and raw.credit is None and raw.magnitude is None:
            empty_amount_seen = True
            skip(row.row_no, "amount unreadable")
            last = None
            continue

        try:
            balance = amount_from_cell(_cell(cells, cols.balance))
        except CellError:
            balance = None
            warnings.append(f"{_where(label, row.row_no)} balance unreadable, left empty")
        if balance is not None:
            raw.balance = (
                -balance.magnitude
                if balance.negative or balance.suffix == "Dr"
                else balance.magnitude
            )
        raws.append(raw)
        last = raw

    if empty_amount_seen:
        hint = (
            "Some amount cells were empty. If this file was saved by a tool that does not "
            "store calculated values, open and re-save it in Excel."
        )
        if hint not in warnings:
            warnings.append(hint)
    return raws


def _positive(amount: CellAmount | None) -> Decimal | None:
    return amount.magnitude if amount is not None and amount.magnitude > 0 else None


def _read_amounts(raw: _Raw, cells: Cells, cols: _Columns) -> None:
    if cols.debit is not None or cols.credit is not None:
        d = amount_from_cell(_cell(cells, cols.debit))
        c = amount_from_cell(_cell(cells, cols.credit))
        if d is None and c is None:
            return
        dv, cv = _positive(d), _positive(c)
        if (dv is None) != (cv is None):
            raw.debit, raw.credit = dv, cv
            raw.snapped = any(a is not None and a.snapped for a in (d, c))
        else:
            raise CellError("amount unreadable")
        return
    a = amount_from_cell(_cell(cells, cols.amount))
    if a is None or a.magnitude == 0:
        return
    raw.magnitude, raw.negative, raw.snapped = a.magnitude, a.negative, a.snapped
    if cols.dr_cr is not None:
        side = _side_from_word(cell_text(_cell(cells, cols.dr_cr)))
        if side is None:
            raise CellError("debit/credit indicator unreadable")
        raw.side = side
    elif a.suffix is not None:
        raw.side = "debit" if a.suffix == "Dr" else "credit"


def _resolve_signs(
    raws: list[_Raw], mapping: ColumnMapping | None, warnings: list[str]
) -> Literal["negative_is_debit", "negative_is_credit"] | None:
    """Turn single amounts into a side. Returns the auto-chosen convention, if any."""
    convention = mapping.amount_sign if mapping else None
    auto = False
    if convention is None and any(r.magnitude is not None and r.side is None for r in raws):
        convention = _choose_convention(raws)
        auto = True
        warnings.append(
            "Amount sign convention was not given; chosen from the balance column: "
            + (
                "negative amounts are debits."
                if convention == "negative_is_debit"
                else "negative amounts are credits."
            )
        )
    for r in raws:
        if r.magnitude is None:
            continue
        if r.side is None:
            r.side = "debit" if r.negative == (convention == "negative_is_debit") else "credit"
            r.side_auto = auto
        _apply_side(r)
    return convention if auto else None


def _apply_side(r: _Raw) -> None:
    if r.side == "debit":
        r.debit = r.magnitude
    else:
        r.credit = r.magnitude


def _choose_convention(raws: list[_Raw]) -> Literal["negative_is_debit", "negative_is_credit"]:
    """Pick the sign convention whose balance arithmetic fits more row pairs.

    Row direction comes from the dates (oldest-first unless they descend). All sums are
    Decimal. A tie, or no comparable pair, means the parser cannot tell: it asks for a
    mapping rather than guess.
    """
    debit_first = mismatches(raws, negative_is_debit=True)
    credit_first = mismatches(raws, negative_is_debit=False)
    if debit_first is None or credit_first is None or debit_first == credit_first:
        raise _NeedsMappingError("amount sign convention unknown")
    return "negative_is_debit" if debit_first < credit_first else "negative_is_credit"


def mismatches(raws: list[_Raw], negative_is_debit: bool) -> int | None:
    signed_rows = [r for r in raws if r.magnitude is not None]
    if len(signed_rows) < 2:
        return None
    dates = [r.when.value for r in signed_rows]
    descending = dates[0] > dates[-1]
    bad = pairs = 0
    for a, b in zip(raws, raws[1:], strict=False):
        if a.sheet_ord != b.sheet_ord:
            continue
        earlier, later = (b, a) if descending else (a, b)
        if later.magnitude is None or earlier.balance is None or later.balance is None:
            continue
        signed = -later.magnitude if later.negative else later.magnitude
        delta = signed if negative_is_debit else -signed
        pairs += 1
        if earlier.balance + delta != later.balance:
            bad += 1
    return bad if pairs else None


# ------------------------------------------------------------------ orchestration


def _apply_confidence(raw: _Raw) -> float:
    penalty = Decimal("0")
    if raw.snapped:
        penalty += Decimal("0.05")
    if raw.when.from_serial:
        penalty += Decimal("0.10")
    if raw.side_auto:
        penalty += Decimal("0.10")
    if raw.when.two_digit_year:
        penalty += Decimal("0.02")
    return float(max(Decimal("0"), Decimal("1") - penalty))


def _header_lines(sheet: _Sheet, header: _Header) -> list[str]:
    lines: list[str] = []
    for _no, cells in sheet.rows[: header.index]:
        text = "  ".join(t for t in (cell_text(c) for c in cells) if t)
        if text:
            lines.append(text)
    return lines


def extract(
    path: Path,
    file_type: str,
    *,
    column_mapping: ColumnMapping | None = None,
) -> ExtractStatementResponse:
    kind: FileKind
    opener: Callable[[Path], _Workbook]
    if file_type == "xlsx":
        kind, opener = "xlsx", _open_xlsx
    elif file_type == "xls":
        kind, opener = "xls", _open_xls
    elif file_type == "csv":
        kind, opener = "csv", _open_csv
    else:
        raise ParserError("UNSUPPORTED_FILE_TYPE", f"'{file_type}' is not a spreadsheet type.")

    workbook = opener(path)
    warnings = list(workbook.warnings)
    sheets = workbook.sheets
    if column_mapping is not None and column_mapping.sheet_name is not None and kind != "csv":
        named = [s for s in sheets if s.name == column_mapping.sheet_name]
        if not named:
            raise ParserError(
                "COLUMN_MAPPING_INVALID",
                f"Sheet '{column_mapping.sheet_name}' was not found in this workbook.",
                _details(sheets),
            )
        sheets = named

    used: list[tuple[_Sheet, _Header]] = []
    for sheet in sheets:
        if column_mapping is not None:
            header = _mapped_header(sheet, column_mapping)
            if header is None:
                warnings.append(f"{_sheet_label(sheet)} skipped — mapped headers not found.")
                continue
            used.append((sheet, header))
        else:
            auto = _auto_header(sheet)
            if isinstance(auto, _Header):
                used.append((sheet, auto))
            else:
                why = "ambiguous header rows" if auto == "ambiguous" else "no header row recognised"
                warnings.append(f"{_sheet_label(sheet)} skipped — {why}.")

    if not used:
        if column_mapping is not None:
            raise ParserError(
                "COLUMN_MAPPING_INVALID",
                "The mapped column headers were not found. Check the header names and retry.",
                _details(sheets),
            )
        raise ParserError(
            "COLUMN_MAPPING_REQUIRED",
            "Could not identify the date, narration and amount columns. Map them once and "
            "upload again.",
            _details(sheets),
        )
    # Sheets skipped only because they were not statements are noted in warnings; keep them
    # out of the response when at least one sheet qualified.

    mapping_order = column_mapping.date_order if column_mapping is not None else "auto"
    closing: list[Decimal] = []
    opening: list[Decimal] = []
    raws: list[_Raw] = []
    data_rows = 0
    try:
        for ordinal, (sheet, header) in enumerate(used, 1):
            table = _walk_table(sheet, header, closing)
            data_rows += sum(1 for t in table if t.kind == "data")
            if data_rows > STATEMENT_MAX_ROWS:
                raise ParserError(
                    "TOO_MANY_ROWS",
                    f"The statement has more than {STATEMENT_MAX_ROWS:,} rows; split it and retry.",
                )
            order, order_warning = _resolve_date_order(table, header, mapping_order)
            if order_warning:
                warnings.append(
                    f"Sheet {sheet.name}: {order_warning}" if sheet.name else order_warning
                )
            raws.extend(_build_raw(sheet, ordinal, header, table, order, warnings, opening))
        chosen_sign = _resolve_signs(raws, column_mapping, warnings)
    except _NeedsMappingError as need:
        raise ParserError(
            "COLUMN_MAPPING_REQUIRED",
            f"{need.message[0].upper()}{need.message[1:]}. Map the columns once and upload again.",
            _details([s for s, _h in used]),
        ) from need

    rows: list[StatementRow] = []
    for raw in raws:
        narration = join_lines(raw.narration)
        who = extract_counterparty(narration)
        rows.append(
            StatementRow(
                date=raw.when.value.isoformat(),
                narration=narration,
                reference=raw.reference,
                debit=None if raw.debit is None else format_money(raw.debit),
                credit=None if raw.credit is None else format_money(raw.credit),
                balance=None if raw.balance is None else format_money(raw.balance),
                confidence=_apply_confidence(raw),
                page=raw.sheet_ord,
                channel=who.channel,
                counterparty_name=who.name,
                counterparty_vpa=who.vpa,
                source_row=raw.row_no,
            )
        )
    if not rows:
        raise ParserError("NO_TRANSACTIONS_FOUND", "No transaction rows were found in this file.")

    first_sheet, first_header = used[0]
    head: HeaderMeta = scan_header_lines(_header_lines(first_sheet, first_header))
    applied = _applied_mapping(
        column_mapping, first_header, first_sheet, kind, len(used), chosen_sign
    )
    meta = StatementMeta(
        bank_detected=head.bank_detected,
        page_count=len(used),
        parser_used="csv:generic" if kind == "csv" else "spreadsheet:generic",
        warnings=warnings,
        opening_balance=None if not opening else format_money(opening[0]),
        closing_balance=None if not closing else format_money(closing[-1]),
        period_from=head.period_from,
        period_to=head.period_to,
        account_number=head.account_number,
        applied_mapping=applied,
    )
    return ExtractStatementResponse(rows=rows, meta=meta)


def _applied_mapping(
    supplied: ColumnMapping | None,
    header: _Header,
    sheet: _Sheet,
    kind: FileKind,
    used_count: int,
    chosen_sign: Literal["negative_is_debit", "negative_is_credit"] | None,
) -> ColumnMapping:
    t, cols = header.texts, header.cols
    split = cols.debit is not None or cols.credit is not None
    optional = {
        "reference": t.get("reference") if cols.reference is not None else None,
        "debit": t.get("debit") if cols.debit is not None else None,
        "credit": t.get("credit") if cols.credit is not None else None,
        "amount": t.get("amount") if not split and cols.amount is not None else None,
        "dr_cr": t.get("indicator") if not split and cols.dr_cr is not None else None,
        "balance": t.get("balance") if cols.balance is not None else None,
    }
    # Optional keys are omitted, never null (Zod's `.optional()` rejects null).
    headers = ColumnMappingHeaders.model_validate(
        {
            "date": t["date"],
            "narration": t["narration"],
            **{k: v for k, v in optional.items() if v is not None},
        }
    )
    sign = (supplied.amount_sign if supplied is not None else None) or chosen_sign
    return ColumnMapping.model_validate(
        {
            "sheet_name": supplied.sheet_name if supplied is not None else None,
            "headers": headers,
            "date_order": supplied.date_order if supplied is not None else "auto",
            **({"amount_sign": sign} if sign is not None else {}),
        }
    )
