"""Date and amount normalisers: pure functions shared by the PDF and spreadsheet paths.

Money is `decimal.Decimal` throughout and leaves this module as an exact decimal
string. There is no float anywhere in here.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Literal

DateOrder = Literal["DMY", "MDY", "YMD"]

_MONTHS = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
}  # fmt: skip

_TIME_TAIL = re.compile(r"[ T]+\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?\s*(?:[AaPp][Mm])?$")
_NUMERIC_DATE = re.compile(r"^(\d{1,4})[/\-.](\d{1,2})[/\-.](\d{1,4})$")
_TEXT_DATE = re.compile(r"^(\d{1,2})[ \-/.]([A-Za-z]{3,9})\.?[ \-/.,]*(\d{4}|\d{2})$")


@dataclass(frozen=True)
class DateParse:
    value: date
    #: True when the year was printed with two digits (a small confidence penalty).
    two_digit_year: bool


def _make_date(year: str, month: int, day: int) -> DateParse | None:
    two_digit = len(year) == 2
    y = 2000 + int(year) if two_digit else int(year)
    try:
        return DateParse(date(y, month, day), two_digit)
    except ValueError:
        return None


def parse_date(text: str, order: DateOrder = "DMY") -> DateParse | None:
    """Parse a printed date. Returns None if it is not a date in the given order.

    `DMY` (the Indian, day-first convention) is the default and the only order the PDF
    path ever uses. Month names are order-independent. Two-digit years become 20YY.
    """
    cleaned = _TIME_TAIL.sub("", text.strip())
    m = _TEXT_DATE.match(cleaned)
    if m:
        month = month_number(m.group(2))
        if month is None:
            return None
        return _make_date(m.group(3), month, int(m.group(1)))
    m = _NUMERIC_DATE.match(cleaned)
    if not m:
        return None
    a, b, c = m.group(1), m.group(2), m.group(3)
    if order == "YMD":
        return _make_date(a, int(b), int(c)) if len(a) == 4 and len(c) <= 2 else None
    if len(a) > 2 or len(c) not in (2, 4):
        return None
    if order == "DMY":
        return _make_date(c, int(b), int(a))
    return _make_date(c, int(a), int(b))


_FULL_MONTHS = {
    "january": 1, "february": 2, "march": 3, "april": 4, "june": 6, "july": 7,
    "august": 8, "september": 9, "sept": 9, "october": 10, "november": 11, "december": 12,
}  # fmt: skip


def month_number(word: str) -> int | None:
    """1-12 for a month name or its 3-letter abbreviation, else None."""
    w = word.lower().rstrip(".")
    return _MONTHS.get(w) or _FULL_MONTHS.get(w)


def numeric_date_parts(text: str) -> tuple[int, int] | None:
    """First and second components of a non-year-first numeric date, else None.

    Used only to detect a month-first spreadsheet column.
    """
    m = _NUMERIC_DATE.match(_TIME_TAIL.sub("", text.strip()))
    if not m or len(m.group(1)) > 2:
        return None
    return int(m.group(1)), int(m.group(2))


def is_year_first(text: str) -> bool:
    m = _NUMERIC_DATE.match(_TIME_TAIL.sub("", text.strip()))
    return bool(m and len(m.group(1)) == 4)


# ------------------------------------------------------------------- amounts


class AmountError(ValueError):
    """The text looks like an amount but cannot be read exactly (garbled, or > 2 decimals)."""


@dataclass(frozen=True)
class AmountParse:
    #: Absolute value, exact.
    magnitude: Decimal
    #: A leading minus or surrounding parentheses.
    negative: bool
    #: A trailing Dr/Cr, as printed.
    suffix: Literal["Dr", "Cr"] | None

    def signed_balance(self) -> Decimal:
        """A balance's sign: Dr, parentheses or a minus are negative (overdrawn)."""
        return -self.magnitude if (self.negative or self.suffix == "Dr") else self.magnitude


_EMPTY_MARKERS = {"", "-", "--", "–", "—"}
_CURRENCY = re.compile(r"(?:₹|\bINR\b|\bRs\b\.?)", re.IGNORECASE)
_SUFFIX = re.compile(r"\s*\b(dr|cr)\b\.?\s*$", re.IGNORECASE)
_PLAIN_NUMBER = re.compile(r"^(?:\d+(?:\.\d*)?|\.\d+)$")


def parse_amount(text: str) -> AmountParse | None:
    """Parse a printed amount. None for an empty cell; AmountError if unreadable.

    Strips rupee marks, commas and spaces. Reads a trailing Dr/Cr, parentheses and a
    leading minus. More than 2 decimals is a reading error, never a rounding case.
    """
    raw = text.strip()
    if raw in _EMPTY_MARKERS:
        return None
    suffix: Literal["Dr", "Cr"] | None = None
    m = _SUFFIX.search(raw)
    if m:
        suffix = "Dr" if m.group(1).lower() == "dr" else "Cr"
        raw = raw[: m.start()]
    raw = _CURRENCY.sub("", raw).strip()
    negative = False
    if raw.startswith("(") and raw.endswith(")"):
        negative, raw = True, raw[1:-1].strip()
    if raw.startswith("-"):
        negative, raw = True, raw[1:].strip()
    elif raw.startswith("+"):
        raw = raw[1:].strip()
    raw = raw.replace(",", "").replace(" ", "")
    if not _PLAIN_NUMBER.match(raw):
        raise AmountError("unreadable amount")
    if "." in raw and len(raw.split(".", 1)[1]) > 2:
        raise AmountError("more than 2 decimal places")
    return AmountParse(Decimal(raw.rstrip(".") or "0"), negative, suffix)


def format_money(value: Decimal) -> str:
    """An exact decimal string with 2 decimals. `value` must already have <= 2 places."""
    quantized = value.quantize(Decimal("0.01"))
    if quantized == 0:
        return "0.00"
    return format(quantized, "f")


def join_lines(parts: list[str]) -> str:
    """Join narration lines with a single space, except around an '@' at the break.

    A UPI narration wrapped mid-VPA ("...9876543210@" / "ybl/Payment") must come back
    whole, so no space is inserted next to a break that touches an '@'.
    """
    out = ""
    for part in parts:
        if out and not (out.endswith("@") or part.startswith("@")):
            out += " "
        out += part
    return out.strip()
