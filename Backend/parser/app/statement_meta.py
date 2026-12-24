"""Statement-level metadata read from the free text ABOVE the transaction table.

Shared by the PDF and spreadsheet paths so both use the same regexes: bank code (from an
IFSC), printed account number and statement period. Pure functions over lines of text.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass

from app.normalise import parse_date

_IFSC = re.compile(r"\b([A-Z]{4})0[A-Z0-9]{6}\b")
_ACCOUNT = re.compile(
    r"(?:account\s*(?:no\.?|number|num)|a/c\s*(?:no\.?|number)?)\s*[:\-.]?\s*([A-Za-z0-9*]{4,})",
    re.IGNORECASE,
)
_DATE = r"(\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}" r"|\d{1,2}[ \-/][A-Za-z]{3,9}[ \-/,]*\d{2,4})"
_PERIOD = re.compile(
    rf"(?:statement\s+period|for\s+the\s+period|period|from)\s*(?:of)?\s*[:\-]?\s*{_DATE}"
    rf"\s*(?:to|through|till|until|-|–)\s*{_DATE}",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class HeaderMeta:
    bank_detected: str | None = None
    account_number: str | None = None
    period_from: str | None = None
    period_to: str | None = None


def scan_header_lines(lines: Iterable[str]) -> HeaderMeta:
    """Find bank code, account number and period in lines that precede the table."""
    text = "\n".join(lines)
    bank: str | None = None
    m = _IFSC.search(text)
    if m:
        bank = m.group(1)

    account: str | None = None
    for am in _ACCOUNT.finditer(text):
        candidate = am.group(1)
        if any(ch.isdigit() for ch in candidate):
            account = candidate
            break

    p_from: str | None = None
    p_to: str | None = None
    pm = _PERIOD.search(text)
    if pm:
        a = parse_date(pm.group(1).strip())
        b = parse_date(pm.group(2).strip())
        if a and b:
            p_from, p_to = a.value.isoformat(), b.value.isoformat()
    return HeaderMeta(bank, account, p_from, p_to)
