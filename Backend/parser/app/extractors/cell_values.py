"""Spreadsheet cell -> exact decimal / ISO date, with no float drift.

Excel stores every number as an IEEE-754 double, so openpyxl and xlrd hand back Python
floats. A float is turned into a `Decimal` ONLY through `Decimal(repr(value))`: `repr` is the
shortest string that round-trips to the same double, so a cell typed as 1234.5 becomes
exactly 1234.5 (never the 50-digit binary expansion of the double). No arithmetic is ever
done on a float; every comparison and sum here is `Decimal`.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation

from app.normalise import AmountError, DateOrder, is_year_first, parse_amount, parse_date

_TWO_PLACES = Decimal("0.01")
_SNAP_TOLERANCE = Decimal("0.000001")
_MAX_SIGNIFICANT_DIGITS = 15
_SERIAL_MIN_YEAR, _SERIAL_MAX_YEAR = 2000, 2099


class CellError(ValueError):
    """A cell that must not be turned into a number. The message is the warning reason."""


@dataclass(frozen=True)
class CellAmount:
    magnitude: Decimal
    negative: bool
    suffix: str | None = None
    #: True when float noise (0.30000000000000004) had to be snapped to paisa.
    snapped: bool = False


@dataclass(frozen=True)
class CellDate:
    value: date
    from_serial: bool = False
    two_digit_year: bool = False


def cell_text(value: object) -> str:
    """Display text of a cell (headers, sample rows, narrations). Never used for money."""
    if value is None:
        return ""
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, datetime):
        return (
            value.date().isoformat() if value.time() == datetime.min.time() else value.isoformat()
        )
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, float):
        return str(int(value)) if value.is_integer() and abs(value) < 1e15 else repr(value)
    return str(value).strip()


def is_empty(value: object) -> bool:
    return value is None or (isinstance(value, str) and not value.strip())


def _significant_digits(value: Decimal) -> int:
    normal = value.normalize()
    _sign, digits, exponent = normal.as_tuple()
    assert isinstance(exponent, int)
    return len(digits) + (exponent if exponent > 0 else 0)


def _from_number(value: int | float) -> CellAmount:
    if isinstance(value, int):
        exact = Decimal(str(value))  # an int: exact
    else:
        if math.isnan(value) or math.isinf(value):
            raise CellError("amount unreadable")
        exact = Decimal(repr(value))
    exponent = exact.as_tuple().exponent
    assert isinstance(exponent, int)
    snapped = False
    try:
        quantized = exact.quantize(_TWO_PLACES)
    except InvalidOperation as exc:
        raise CellError("amount exceeds exact precision") from exc
    if -exponent > 2:
        if abs(exact - quantized) >= _SNAP_TOLERANCE:
            raise CellError("amount has more than 2 decimal places")
        snapped = True
    if _significant_digits(quantized) > _MAX_SIGNIFICANT_DIGITS:
        raise CellError("amount exceeds exact precision")
    return CellAmount(abs(quantized), quantized < 0, None, snapped)


def amount_from_cell(value: object) -> CellAmount | None:
    """A cell -> exact amount. None = empty cell; CellError = the row must be skipped."""
    if is_empty(value):
        return None
    if isinstance(value, bool):
        raise CellError("amount unreadable")
    if isinstance(value, int | float):
        return _from_number(value)
    if isinstance(value, str):
        try:
            parsed = parse_amount(value)
        except AmountError as exc:
            raise CellError(
                "amount has more than 2 decimal places"
                if "decimal" in str(exc)
                else "amount unreadable"
            ) from exc
        if parsed is None:
            return None
        if len(parsed.magnitude.as_tuple().digits) > _MAX_SIGNIFICANT_DIGITS:
            raise CellError("amount exceeds exact precision")
        return CellAmount(parsed.magnitude, parsed.negative, parsed.suffix)
    raise CellError("amount unreadable")


def parse_text_date(text: str, order: str) -> CellDate | None:
    """Text date under a resolved order ('DMY', 'MDY', 'YMD' or 'auto' = year-first else DMY)."""
    if order == "auto":
        effective: DateOrder = "YMD" if is_year_first(text) else "DMY"
    else:
        effective = order  # type: ignore[assignment]
    parsed = parse_date(text, effective)
    return None if parsed is None else CellDate(parsed.value, False, parsed.two_digit_year)


def date_from_cell(value: object, epoch: date, order: str) -> CellDate | None:
    """A cell -> date. A date-typed cell has no ordering ambiguity; text follows `order`."""
    if isinstance(value, datetime):
        return CellDate(value.date())
    if isinstance(value, date):
        return CellDate(value)
    if isinstance(value, bool):
        return None
    if isinstance(value, int | float):
        if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
            return None
        try:
            converted = epoch + timedelta(days=int(value))
        except OverflowError:
            return None
        if _SERIAL_MIN_YEAR <= converted.year <= _SERIAL_MAX_YEAR:
            return CellDate(converted, from_serial=True)
        return None
    if isinstance(value, str):
        return parse_text_date(value.strip(), order)
    return None
