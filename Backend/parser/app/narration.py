"""Counterparty extraction from a narration: pure text in, text out.

`extract_counterparty(narration)` reads the payment rail, the raw counterparty name and a
UPI VPA from the narration exactly as emitted. It never decides whether two names are the
same party and has no list of the company's parties (HANDOFF §2.1). Where no rule finds a
name it returns None: it never guesses.

Imports: standard library and `app.models` only. No file, environment or network access.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.models import StatementChannel


@dataclass(frozen=True)
class CounterpartyExtraction:
    channel: StatementChannel
    name: str | None
    vpa: str | None


# ------------------------------------------------------------ constant tables

#: Leading keyword(s) -> channel, first match wins. Multi-word entries are listed as regexes.
_LEADING: tuple[tuple[str, StatementChannel], ...] = (
    (r"UPI", "upi"),
    (r"NEFT", "neft"),
    (r"IMPS|MMT", "imps"),
    (r"RTGS", "rtgs"),
    (r"NACH|ACH|ECS", "nach"),
    (r"CHQ|CLG|CHEQUE", "cheque"),
    (r"ATM|CASH|CSH", "cash"),
    (r"TRF|TRANSFER|INB|BY TRANSFER|TO TRANSFER", "transfer"),
    (r"CHARGES|CHGS|INT PD|INT\.PD|INTEREST|GST|SMS|AMC|TDS", "bank"),
)
_LEADING_RES = tuple(
    (re.compile(rf"^(?:{pattern})(?![A-Z0-9])"), channel) for pattern, channel in _LEADING
)

#: Bank-originated keywords found anywhere ("BANK CHARGES INCL GST").
_BANK_ANYWHERE = re.compile(
    r"(?<![A-Z0-9])(?:CHARGES|CHGS|INT PD|INT\.PD|INTEREST|GST|SMS|AMC|TDS)(?![A-Z0-9])"
)

_CHANNEL_WORDS = frozenset(
    "UPI NEFT IMPS MMT RTGS NACH ACH ECS CHQ CLG CHEQUE ATM CASH CSH TRF TRANSFER INB".split()
)
_DIRECTION = frozenset({"DR", "CR", "P2A", "P2M"})
_BANKS_AND_HANDLES = frozenset(
    """HDFC HDFCBANK ICICI ICICIBANK SBI SBIN AXIS AXISBANK KOTAK KMBL YESB YESBANK PAYTM PPBL
    YBL IBL AXL APL OKAXIS OKICICI OKHDFCBANK OKSBI PNB BOB IDFC IDFCFIRST INDB UBIN CNRB FBL
    PYTM AIRTEL FREECHARGE""".split()
)
_MONTHS = frozenset(
    """JAN FEB MAR APR MAY JUN JUL AUG SEP SEPT OCT NOV DEC JANUARY FEBRUARY MARCH APRIL JUNE
    JULY AUGUST SEPTEMBER OCTOBER NOVEMBER DECEMBER""".split()
)

_IFSC = re.compile(r"^[A-Z]{4}0[A-Z0-9]{6}$")
_VPA = re.compile(r"^[\w.\-]+@[a-z]+$", re.IGNORECASE)
_SEPARATORS = re.compile(r"[/:\-]")
_STRUCTURED = frozenset({"upi", "neft", "imps", "rtgs", "nach", "cheque", "transfer"})


# -------------------------------------------------------------------- helpers


def _letter_ratio(token: str) -> float:
    chars = [c for c in token if not c.isspace()]
    if not chars:
        return 0.0
    return sum(c.isalpha() for c in chars) / len(chars)


def _is_noise_word(word: str) -> bool:
    """Words that are never part of a name: digits, direction markers, banks, months, ..."""
    upper = word.upper()
    return (
        not upper
        or upper.isdigit()
        or bool(_IFSC.match(upper))
        or upper in _DIRECTION
        or upper in _BANKS_AND_HANDLES
        or upper in _MONTHS
        or upper in _CHANNEL_WORDS
    )


def _survives(token: str) -> bool:
    """Whole-token candidate filter (step 3)."""
    stripped = token.strip()
    if _is_noise_word(stripped):
        return False
    return _letter_ratio(stripped) >= 0.6


def _clean_words(text: str) -> str | None:
    """Free text -> the words that can be part of a name, or None if fewer than two."""
    words = [w for w in text.split() if not _is_noise_word(w) and _letter_ratio(w) >= 0.6]
    return " ".join(words) if len(words) >= 2 else None


def _detect_channel(collapsed: str) -> tuple[StatementChannel, int]:
    """Channel and the length of the leading keyword consumed (0 if not leading)."""
    upper = collapsed.upper().lstrip(" .,-:/*")
    offset = len(collapsed) - len(collapsed.lstrip(" .,-:/*"))
    for pattern, channel in _LEADING_RES:
        m = pattern.match(upper)
        if m:
            return channel, offset + m.end()
    if _BANK_ANYWHERE.search(collapsed.upper()):
        return "bank", 0
    return "other", 0


# ----------------------------------------------------------------- public API


def extract_counterparty(narration: str) -> CounterpartyExtraction:
    collapsed = re.sub(r"\s+", " ", narration).strip()
    channel, consumed = _detect_channel(collapsed)

    if channel in ("cash", "bank"):
        return CounterpartyExtraction(channel, None, None)

    raw_tokens = [t.strip() for t in _SEPARATORS.split(collapsed)]
    raw_tokens = [t for t in raw_tokens if t]

    # VPA: first token shaped like name@handle, lower-cased.
    vpa: str | None = None
    vpa_index: int | None = None
    for i, token in enumerate(raw_tokens):
        if " " not in token and _VPA.match(token):
            vpa, vpa_index = token.lower(), i
            break

    name: str | None = None
    if channel == "other":
        name = _longest_word_run(raw_tokens)
    elif len(raw_tokens) <= 1:
        # Free text after the channel keyword: "NEFT SALARY APRIL STAFF".
        if channel in _STRUCTURED:
            name = _clean_words(collapsed[consumed:])
    else:
        tokens = raw_tokens[1:]  # the first token is the channel descriptor ("NEFT CR", "CHQ DEP")
        offset_vpa = None if vpa_index is None else vpa_index - 1
        name = _positional_name(channel, collapsed, tokens, offset_vpa)

    return CounterpartyExtraction(channel, name, vpa)


def _positional_name(
    channel: StatementChannel, collapsed: str, tokens: list[str], vpa_index: int | None
) -> str | None:
    is_mmt = collapsed.upper().startswith("MMT")

    if is_mmt:
        # MMT/IMPS/<ref>/<note>/<NAME>/<IFSC>: the token immediately before the IFSC/bank token.
        for i, token in enumerate(tokens):
            upper = token.upper()
            if _IFSC.match(upper) or upper in _BANKS_AND_HANDLES:
                return tokens[i - 1] if i > 0 and _survives(tokens[i - 1]) else None
        return None

    if channel in ("neft", "rtgs") and tokens and _IFSC.match(tokens[0].upper()):
        # NEFT CR-<IFSC>-<NAME>-<UTR>: the token between the IFSC and the UTR.
        return tokens[1] if len(tokens) > 1 and _survives(tokens[1]) else None

    candidates = tokens if vpa_index is None else tokens[:vpa_index]
    for token in candidates:
        if _VPA.match(token) and " " not in token:
            continue
        if _survives(token):
            return token
    return None


def _longest_word_run(tokens: list[str]) -> str | None:
    """`other` channel: the longest run of 2+ surviving letter-words within one token."""
    best: str | None = None
    best_len = 1
    for token in tokens:
        cleaned = _clean_words(token)
        if cleaned is not None and len(cleaned.split()) > best_len:
            best, best_len = cleaned, len(cleaned.split())
    return best
