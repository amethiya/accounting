"""Header-synonym tables for the generic statement parsers (PDF and spreadsheet).

All phrases are stored normalised: lower-case, every run of non-alphanumeric characters
collapsed to one space ("Chq/Ref No" -> "chq ref no").
"""

from __future__ import annotations

import re
from typing import Literal

Role = Literal[
    "date", "narration", "reference", "debit", "credit", "amount", "indicator", "balance"
]

#: Date columns in priority order: the first kind present is the transaction date.
DATE_KINDS: tuple[str, ...] = ("txn_date", "date", "post_date", "value_date")

_DATE_SYNONYMS: dict[str, tuple[str, ...]] = {
    "txn_date": ("txn date", "tran date", "transaction date", "txn dt", "tran dt", "trans date"),
    "date": ("date",),
    "post_date": ("post date", "posting date", "post dt"),
    "value_date": ("value date", "value dt"),
}

_ROLE_SYNONYMS: dict[Role, tuple[str, ...]] = {
    "narration": (
        "narration", "description", "particulars", "details", "transaction details",
        "transaction remarks", "remarks",
    ),
    "reference": (
        "chq ref no", "chq no", "ref no", "cheque no", "cheque number", "reference",
        "reference no", "utr", "chq ref number", "instrument no",
    ),
    "debit": (
        "withdrawal", "withdrawal amt", "withdrawal amount", "withdrawals", "debit",
        "debit amount", "debits", "dr", "dr amount",
    ),
    "credit": (
        "deposit", "deposit amt", "deposit amount", "deposits", "credit", "credit amount",
        "credits", "cr", "cr amount",
    ),
    "amount": ("amount", "transaction amount", "txn amount"),
    "indicator": ("dr cr", "cr dr", "type", "debit credit", "txn type"),
    "balance": ("balance", "closing balance", "running balance", "bal", "available balance"),
}  # fmt: skip

_NORMALISE_RE = re.compile(r"[^a-z0-9]+")


def normalise_label(text: str) -> str:
    """Lower-case and collapse every run of non-alphanumerics to one space."""
    return _NORMALISE_RE.sub(" ", text.lower()).strip()


_PHRASE_TO_ROLE: dict[str, tuple[Role, str | None]] = {}
for _kind, _phrases in _DATE_SYNONYMS.items():
    for _p in _phrases:
        _PHRASE_TO_ROLE[_p] = ("date", _kind)
for _role, _phrases in _ROLE_SYNONYMS.items():
    for _p in _phrases:
        _PHRASE_TO_ROLE.setdefault(_p, (_role, None))

#: Longest phrase, in words: bounds the n-gram search over a PDF header line.
MAX_PHRASE_WORDS = max(len(p.split()) for p in _PHRASE_TO_ROLE)


def classify_label(text: str) -> tuple[Role, str | None] | None:
    """(role, date_kind) for a header cell's text, or None if it is not a known header."""
    return _PHRASE_TO_ROLE.get(normalise_label(text))


# Opening / closing / total row labels, matched at the start of the normalised text.
_OPENING = ("opening balance", "opening bal", "b f", "bf", "brought forward", "balance b f")
_CLOSING = ("closing balance", "closing bal", "c f", "cf", "carried forward", "balance c f")
_TOTAL = ("total", "grand total", "totals")


def _starts_with_label(text: str, labels: tuple[str, ...]) -> bool:
    norm = normalise_label(text)
    return any(norm == label or norm.startswith(label + " ") for label in labels)


def is_opening_label(text: str) -> bool:
    return _starts_with_label(text, _OPENING)


def is_closing_label(text: str) -> bool:
    return _starts_with_label(text, _CLOSING)


def is_total_label(text: str) -> bool:
    return _starts_with_label(text, _TOTAL)
