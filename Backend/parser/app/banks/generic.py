"""Generic, layout-agnostic parser for text-layer bank-statement PDFs.

Input is pdfplumber's positioned words. The header row defines column bands (x-ranges);
a line whose date band holds a date starts a transaction, and following lines with text
only in the narration/reference bands continue it. Rows come out in printed order and
are never re-sorted: Node works out the direction (T-0402).

No bank-specific knowledge lives here (see `registry.py`). This module never guesses:
a row whose amount cannot be read exactly is skipped with a warning, so the running-
balance check in Node flags the gap.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any

from pdfplumber.pdf import PDF

from app.banks.generic_headers import (
    DATE_KINDS,
    MAX_PHRASE_WORDS,
    Role,
    classify_label,
    is_closing_label,
    is_opening_label,
    is_total_label,
    normalise_label,
)
from app.models import ExtractStatementResponse, StatementMeta, StatementRow
from app.narration import extract_counterparty
from app.normalise import (
    AmountError,
    AmountParse,
    format_money,
    join_lines,
    parse_amount,
    parse_date,
)
from app.statement_meta import HeaderMeta, scan_header_lines

PARSER_USED = "digital_pdf:generic"

_LINE_TOLERANCE = 3.0
_STRADDLE_OVERLAP = 1.0
_FOOTER = re.compile(
    r"^page\s*\d+(\s*(of|/)\s*\d+)?$|^\d+\s*(of|/)\s*\d+$|computer[- ]generated"
    r"|end of statement|registered office|^\W*statement generated",
    re.IGNORECASE,
)
_DEBIT_WORDS = {"dr", "d", "debit", "withdrawal", "w"}
_CREDIT_WORDS = {"cr", "c", "credit", "deposit"}


@dataclass(frozen=True)
class _Word:
    text: str
    x0: float
    x1: float
    top: float
    bottom: float


@dataclass(frozen=True)
class _Cell:
    role: Role
    kind: str | None
    x0: float
    x1: float


@dataclass
class _Layout:
    """Column bands for a table. `cells` are sorted by x; band i spans lows[i]..highs[i]."""

    cells: list[_Cell]
    lows: list[float]
    highs: list[float]
    by_role: dict[str, int] = field(default_factory=dict)

    def index(self, role: str) -> int | None:
        return self.by_role.get(role)


@dataclass
class _Line:
    words: list[_Word]
    text: str
    cells: dict[int, str]
    straddled: set[int]


@dataclass
class _Pending:
    """A transaction being assembled from a dated line and its continuation lines."""

    page: int
    date_iso: str
    two_digit_year: bool
    narration: list[str]
    reference: list[str]
    debit: str
    credit: str
    amount: str
    indicator: str
    balance: str
    straddle: bool
    lines: int = 1


@dataclass
class _Entry:
    row: StatementRow
    debit: Decimal | None
    credit: Decimal | None
    balance: Decimal | None


# ----------------------------------------------------------------- layout


_NUMERIC_ROLES = frozenset({"debit", "credit", "amount", "balance"})
#: Widest plausible printed amount, in points, used to place the left edge of a numeric band.
_NUMERIC_WIDTH = 55.0


def _boundary(prev: _Cell, nxt: _Cell) -> float:
    """The x that separates two adjacent columns.

    Text columns are left-aligned, so a text column starts at its header. Amount columns
    are usually right-aligned under a header that can be narrower than the numbers, so an
    amount column's left edge is estimated from its right edge.
    """
    midpoint = (prev.x1 + nxt.x0) / 2
    if nxt.role in _NUMERIC_ROLES:
        if prev.role in _NUMERIC_ROLES:
            return midpoint
        edge = min(nxt.x0, nxt.x1 - _NUMERIC_WIDTH) - 2
        return edge if edge > prev.x1 else midpoint
    edge = nxt.x0 - 2
    return edge if edge > prev.x0 else midpoint


def _find_header(words: list[_Word]) -> _Layout | None:
    """Recognise a header line by greedy longest synonym match; None if it is not one."""
    ordered = sorted(words, key=lambda w: w.x0)
    found: list[_Cell] = []
    i = 0
    while i < len(ordered):
        matched = False
        for n in range(min(MAX_PHRASE_WORDS, len(ordered) - i), 0, -1):
            phrase = " ".join(w.text for w in ordered[i : i + n])
            hit = classify_label(phrase)
            if hit:
                role, kind = hit
                found.append(_Cell(role, kind, ordered[i].x0, ordered[i + n - 1].x1))
                i += n
                matched = True
                break
        if not matched:
            i += 1

    roles = {c.role for c in found}
    if not ({"date", "narration"} <= roles and roles & {"debit", "credit", "amount", "balance"}):
        return None

    lows = [float("-inf")]
    highs: list[float] = []
    for prev, nxt in zip(found, found[1:], strict=False):
        boundary = _boundary(prev, nxt)
        highs.append(boundary)
        lows.append(boundary)
    highs.append(float("inf"))

    layout = _Layout(found, lows, highs)
    # First column of each role wins, except dates, which follow the kind priority.
    for idx, cell in enumerate(found):
        if cell.role != "date":
            layout.by_role.setdefault(cell.role, idx)
    best_date: int | None = None
    best_rank = len(DATE_KINDS)
    for idx, cell in enumerate(found):
        if cell.role == "date" and cell.kind in DATE_KINDS:
            rank = DATE_KINDS.index(cell.kind)
            if rank < best_rank:
                best_date, best_rank = idx, rank
    if best_date is not None:
        layout.by_role["date"] = best_date
    return layout


def _assign(layout: _Layout, word: _Word) -> tuple[int, bool]:
    """Band with the largest horizontal overlap; flag when a second band also overlaps."""
    overlaps = [
        min(hi, word.x1) - max(lo, word.x0)
        for lo, hi in zip(layout.lows, layout.highs, strict=True)
    ]
    best = max(range(len(overlaps)), key=lambda i: overlaps[i])
    others = [o for i, o in enumerate(overlaps) if i != best]
    return best, bool(others) and max(others) > _STRADDLE_OVERLAP


def _group_lines(words: list[_Word]) -> list[list[_Word]]:
    lines: list[list[_Word]] = []
    mids: list[float] = []
    for w in sorted(words, key=lambda w: ((w.top + w.bottom) / 2, w.x0)):
        mid = (w.top + w.bottom) / 2
        if lines and abs(mid - mids[-1]) <= _LINE_TOLERANCE:
            lines[-1].append(w)
        else:
            lines.append([w])
            mids.append(mid)
    return [sorted(line, key=lambda w: w.x0) for line in lines]


def _build_line(layout: _Layout | None, words: list[_Word]) -> _Line:
    text = " ".join(w.text for w in words)
    cells: dict[int, str] = {}
    straddled: set[int] = set()
    if layout is not None:
        parts: dict[int, list[str]] = {}
        for w in words:
            col, straddle = _assign(layout, w)
            parts.setdefault(col, []).append(w.text)
            if straddle:
                straddled.add(col)
        cells = {c: " ".join(p) for c, p in parts.items()}
    return _Line(words, text, cells, straddled)


# ------------------------------------------------------------------ helpers


def _single_value(line: _Line, layout: _Layout, balance_only: bool) -> Decimal | None:
    """The one balance a label row carries (opening / closing / total), if unambiguous."""
    b = layout.index("balance")
    if b is not None and line.cells.get(b, "").strip():
        try:
            parsed = parse_amount(line.cells[b])
        except AmountError:
            return None
        return None if parsed is None else parsed.signed_balance()
    if balance_only:
        return None
    values: list[AmountParse] = []
    for role in ("debit", "credit", "amount"):
        i = layout.index(role)
        if i is not None and line.cells.get(i, "").strip():
            try:
                parsed = parse_amount(line.cells[i])
            except AmountError:
                return None
            if parsed is not None:
                values.append(parsed)
    return values[0].signed_balance() if len(values) == 1 else None


def _side_from_indicator(text: str) -> str | None:
    word = normalise_label(text)
    if word in _DEBIT_WORDS:
        return "debit"
    if word in _CREDIT_WORDS:
        return "credit"
    return None


# ----------------------------------------------------------------- the parse


class _Parser:
    def __init__(self) -> None:
        self.layout: _Layout | None = None
        self.pending: _Pending | None = None
        self.entries: list[_Entry] = []
        self.warnings: list[str] = []
        self.opening: Decimal | None = None
        self.closing: Decimal | None = None
        self.header_lines: list[str] = []

    # -- row lifecycle
    def _skip(self, p: _Pending, reason: str) -> None:
        self.warnings.append(f"page {p.page}: row dated {p.date_iso} skipped — {reason}")

    def flush(self) -> None:
        p, self.pending = self.pending, None
        if p is None or self.layout is None:
            return
        narration = join_lines(p.narration)
        if not narration:
            self._skip(p, "narration missing")
            return
        layout = self.layout
        penalty = Decimal("0")
        if p.straddle:
            penalty += Decimal("0.20")
        if p.two_digit_year:
            penalty += Decimal("0.02")
        if p.lines > 4:
            penalty += Decimal("0.05")

        try:
            debit, credit, side_penalty = self._read_side(p, layout)
        except AmountError:
            self._skip(p, "amount unreadable")
            return
        if debit is None and credit is None:
            self._skip(p, "amount unreadable")
            return
        penalty += side_penalty

        balance: Decimal | None = None
        if p.balance.strip():
            try:
                parsed = parse_amount(p.balance)
                balance = None if parsed is None else parsed.signed_balance()
            except AmountError:
                self.warnings.append(
                    f"page {p.page}: row dated {p.date_iso} balance unreadable, left empty"
                )

        reference = "".join(p.reference).strip() or None
        who = extract_counterparty(narration)
        row = StatementRow(
            date=p.date_iso,
            narration=narration,
            reference=reference,
            debit=None if debit is None else format_money(debit),
            credit=None if credit is None else format_money(credit),
            balance=None if balance is None else format_money(balance),
            confidence=float(max(Decimal("0"), Decimal("1") - penalty)),
            page=p.page,
            channel=who.channel,
            counterparty_name=who.name,
            counterparty_vpa=who.vpa,
            source_row=None,
        )
        self.entries.append(_Entry(row, debit, credit, balance))

    @staticmethod
    def _read_side(p: _Pending, layout: _Layout) -> tuple[Decimal | None, Decimal | None, Decimal]:
        """(debit, credit, confidence penalty). Exactly one side, above zero, or (None, None)."""
        none = Decimal("0")
        if layout.index("debit") is not None or layout.index("credit") is not None:
            d = parse_amount(p.debit)
            c = parse_amount(p.credit)
            dv = d.magnitude if d and d.magnitude > 0 else None
            cv = c.magnitude if c and c.magnitude > 0 else None
            if (dv is None) == (cv is None):
                return None, None, none
            return dv, cv, none
        if layout.index("amount") is None:
            return None, None, none
        a = parse_amount(p.amount)
        if a is None or a.magnitude == 0:
            return None, None, none
        side = _side_from_indicator(p.indicator) if layout.index("indicator") is not None else None
        penalty = none
        if side is None and a.suffix is not None:
            side = "debit" if a.suffix == "Dr" else "credit"
            penalty = Decimal("0.10")
        if side is None:
            return None, None, none
        return (a.magnitude, None, penalty) if side == "debit" else (None, a.magnitude, penalty)

    # -- line handling
    def handle_page(self, page_no: int, words: list[_Word], is_first: bool) -> None:
        grouped = _group_lines(words)

        # Locate this page's header line, if any. Lines above it are not table lines.
        header_at: int | None = None
        new_layout: _Layout | None = None
        for i, line_words in enumerate(grouped):
            candidate = _find_header(line_words)
            if candidate is not None:
                header_at, new_layout = i, candidate
                break

        if is_first:
            above = grouped if header_at is None else grouped[:header_at]
            self.header_lines = [" ".join(w.text for w in lw) for lw in above]

        start = 0
        if header_at is not None and new_layout is not None:
            self.flush()
            self.layout = new_layout
            start = header_at + 1
        elif self.layout is None:
            return

        for line_words in grouped[start:]:
            # A repeated header mid-page resets the bands.
            repeat = _find_header(line_words)
            if repeat is not None:
                self.flush()
                self.layout = repeat
                continue
            self._handle_line(page_no, _build_line(self.layout, line_words))

    def _handle_line(self, page_no: int, line: _Line) -> None:
        layout = self.layout
        assert layout is not None
        if not line.text.strip():
            return
        if _FOOTER.search(line.text.strip()):
            self.flush()
            return

        date_i = layout.index("date")
        narr_i = layout.index("narration")
        date_text = line.cells.get(date_i, "") if date_i is not None else ""
        narr_text = line.cells.get(narr_i, "") if narr_i is not None else ""
        parsed_date = parse_date(date_text) if date_text else None

        labels = (narr_text, line.text, date_text)
        if any(t and is_opening_label(t) for t in labels):
            self.flush()
            value = _single_value(line, layout, balance_only=False)
            if value is not None and self.opening is None:
                self.opening = value
            return
        if any(t and is_closing_label(t) for t in labels):
            self.flush()
            value = _single_value(line, layout, balance_only=False)
            if value is not None:
                self.closing = value
            return
        if parsed_date is None and any(t and is_total_label(t) for t in labels):
            self.flush()
            value = _single_value(line, layout, balance_only=True)
            if value is not None:
                self.closing = value
            return

        if parsed_date is not None:
            self.flush()

            def cell(role: str) -> str:
                i = layout.index(role)
                return line.cells.get(i, "") if i is not None else ""

            amount_cols = {layout.index(r) for r in ("debit", "credit", "amount")}
            straddle = bool(line.straddled & ({date_i} | {c for c in amount_cols if c is not None}))
            self.pending = _Pending(
                page=page_no,
                date_iso=parsed_date.value.isoformat(),
                two_digit_year=parsed_date.two_digit_year,
                narration=[narr_text] if narr_text else [],
                reference=[cell("reference")] if cell("reference") else [],
                debit=cell("debit"),
                credit=cell("credit"),
                amount=cell("amount"),
                indicator=cell("indicator"),
                balance=cell("balance"),
                straddle=straddle,
            )
            return

        # Continuation: only narration/reference text, nothing in date or amount bands.
        if self.pending is None:
            return
        blocked = {
            layout.index(r) for r in ("date", "debit", "credit", "amount", "balance", "indicator")
        }
        if any(col in blocked for col in line.cells):
            return
        ref_i = layout.index("reference")
        added = False
        for col, text in line.cells.items():
            if col == ref_i:
                self.pending.reference.append(text)
            elif col == narr_i:
                self.pending.narration.append(text)
                added = True
        if added:
            self.pending.lines += 1


def _apply_balance_check(entries: list[_Entry]) -> list[StatementRow]:
    """Lower `confidence` by 0.30 where a row's balance disagrees with its neighbour's.

    The direction (oldest-first or newest-first) is inferred from which fits more pairs;
    rows are never re-ordered, dropped or changed otherwise.
    """
    n = len(entries)

    def fits(later: _Entry, earlier: _Entry) -> bool | None:
        if later.balance is None or earlier.balance is None:
            return None
        delta = (later.credit or Decimal(0)) - (later.debit or Decimal(0))
        return earlier.balance + delta == later.balance

    forward = [fits(entries[i], entries[i - 1]) if i > 0 else None for i in range(n)]
    reverse = [fits(entries[i], entries[i + 1]) if i < n - 1 else None for i in range(n)]
    chosen = forward if forward.count(True) >= reverse.count(True) else reverse

    rows: list[StatementRow] = []
    for entry, ok in zip(entries, chosen, strict=True):
        row = entry.row
        if ok is False:
            lowered = max(0.0, float(Decimal(str(row.confidence)) - Decimal("0.30")))
            row = row.model_copy(update={"confidence": lowered})
        rows.append(row)
    return rows


def parse_pdf(pdf: PDF) -> ExtractStatementResponse:
    """Parse an open, decrypted, text-layer PDF into statement rows and metadata."""
    parser = _Parser()
    for index, page in enumerate(pdf.pages):
        raw: list[dict[str, Any]] = page.extract_words(
            x_tolerance=2, y_tolerance=2, keep_blank_chars=False, use_text_flow=False
        )
        words = [
            _Word(
                str(w["text"]), float(w["x0"]), float(w["x1"]), float(w["top"]), float(w["bottom"])
            )
            for w in raw
        ]
        parser.handle_page(index + 1, words, is_first=index == 0)
        page.flush_cache()
    parser.flush()

    head: HeaderMeta = scan_header_lines(parser.header_lines)
    meta = StatementMeta(
        bank_detected=head.bank_detected,
        page_count=len(pdf.pages),
        parser_used=PARSER_USED,
        warnings=parser.warnings,
        opening_balance=None if parser.opening is None else format_money(parser.opening),
        closing_balance=None if parser.closing is None else format_money(parser.closing),
        period_from=head.period_from,
        period_to=head.period_to,
        account_number=head.account_number,
        applied_mapping=None,
    )
    return ExtractStatementResponse(rows=_apply_balance_check(parser.entries), meta=meta)
