"""Bank-parser registry: IFSC bank code -> parser, with a generic fallback.

This is real, permanent lookup machinery — unlike the parser modules it
selects between, it is not a stub. It stays this small and boring on
purpose: it does exactly one job, matching a bank name to the callable that
knows how to read that bank's statement layout, and it never itself reads a
file or knows what the rows extracted from one mean.
"""

from __future__ import annotations

from collections.abc import Callable

from pdfplumber.pdf import PDF

from app.banks import generic
from app.models import ExtractStatementResponse

BankParser = Callable[[PDF], ExtractStatementResponse]

#: Keyed by IFSC bank code ("HDFC", "ICIC", "SBIN", ...). Empty in v1: every bank goes to
#: the generic parser. One entry per bank is added only with a real redacted sample and a
#: golden file (HANDOFF §6.3; open question #6).
_REGISTRY: dict[str, BankParser] = {}


def get_parser(bank_hint: str | None) -> BankParser:
    """Return the parser for `bank_hint`, falling back to the generic one.

    Matching is case-insensitive on the bank code. An unknown or absent
    hint always resolves to the generic fallback rather than raising, so an
    unrecognised bank still gets a best-effort extraction attempt.
    """
    if bank_hint:
        parser = _REGISTRY.get(bank_hint.strip().upper())
        if parser is not None:
            return parser
    return generic.parse_pdf
