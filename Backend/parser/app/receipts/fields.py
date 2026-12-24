"""Field extraction over ordered text lines (T-1502 D5, D6). Pure: no I/O, no business logic.

Everything here reads what is PRINTED on the document. Which GSTIN is whose, which party or
category it is, and whether tax is claimable are decided downstream, never here.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal, InvalidOperation

CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
GSTIN_RE = re.compile(r"(?<![A-Z0-9])\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z](?![A-Z0-9])")
_ZERO = Decimal("0.00")


@dataclass(frozen=True)
class Line:
    text: str
    confidence: float  # source quality: 1.0 for a text layer, OCR line confidence otherwise
    page: int  # 1-based


@dataclass
class Gstin:
    value: str
    checksum_valid: bool


@dataclass
class Found:
    value: str
    confidence: float


@dataclass
class Extracted:
    vendor: Found | None = None
    gstins: list[Gstin] = field(default_factory=list)
    invoice_number: Found | None = None
    date: Found | None = None
    total: Found | None = None
    subtotal: Found | None = None
    cgst: str | None = None
    sgst: str | None = None
    igst: str | None = None
    cess: str | None = None
    tax_rate: str | None = None
    tax_amount: Found | None = None
    confidence: float = 0.0
    warnings: list[str] = field(default_factory=list)


# ------------------------------------------------------------------ helpers


def normalise(text: str) -> str:
    text = unicodedata.normalize("NFKC", text)
    text = re.sub(r"₹|\bRs\.?(?=\s|\d|$)|\bINR\b", " ", text, flags=re.I)
    return re.sub(r"\s+", " ", text).strip()


def gstin_check_char(first14: str) -> str:
    total = 0
    for i, ch in enumerate(first14):
        product = CHARSET.index(ch) * (1 if i % 2 == 0 else 2)
        total += product // 36 + product % 36
    return CHARSET[(36 - total % 36) % 36]


def gstin_checksum_valid(gstin: str) -> bool:
    return (
        len(gstin) == 15
        and all(c in CHARSET for c in gstin)
        and (gstin_check_char(gstin[:14]) == gstin[14])
    )


_MONEY_RE = re.compile(r"(?<![\w.,/-])\d[\d,]*(?:\.\d{1,2})?(?![\w/-]|\.\d)(?!\s*%)")
_GROUPING_OK = re.compile(r"^\d{1,3}(?:,\d{2,3})*$|^\d+$")


def parse_money(token: str) -> Decimal | None:
    """Indian or Western grouping, at most 2 decimals. Never a float."""
    whole, _, frac = token.partition(".")
    if not _GROUPING_OK.match(whole) or len(frac) > 2:
        return None
    try:
        return Decimal(whole.replace(",", "") + ("." + frac if frac else ""))
    except InvalidOperation:
        return None


def money_tokens(text: str) -> list[Decimal]:
    out: list[Decimal] = []
    for m in _MONEY_RE.finditer(text):
        value = parse_money(m.group(0).rstrip(","))
        if value is not None:
            out.append(value)
    return out


def fmt(value: Decimal) -> str:
    return f"{value.quantize(Decimal('0.01')):f}"


# -------------------------------------------------------------------- dates

_MONTHS = {
    m: i + 1
    for i, m in enumerate(
        ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
    )
}
_MON = r"(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*"
_DATE_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("iso", re.compile(r"(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)")),
    ("num", re.compile(r"(?<!\d)(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4}|\d{2})(?!\d)")),
    (
        "dmy",
        re.compile(rf"(?<!\d)(\d{{1,2}})[\s\-/.]*{_MON}[\s\-/.,]*(\d{{4}}|\d{{2}})(?!\d)", re.I),
    ),
    ("mdy", re.compile(rf"(?<![a-z]){_MON}\.?\s+(\d{{1,2}}),?\s+(\d{{4}})(?!\d)", re.I)),
]


def _year(y: str) -> int:
    return 2000 + int(y) if len(y) == 2 else int(y)


def _mk(y: int, m: int, d: int) -> date | None:
    try:
        return date(y, m, d)
    except ValueError:
        return None


def find_date(text: str) -> tuple[date, bool] | None:
    """First plausible date in `text`: (date, ambiguous). Numeric dates read day-first."""
    best: tuple[int, date, bool] | None = None
    for kind, pat in _DATE_PATTERNS:
        for m in pat.finditer(text):
            g = m.groups()
            ambiguous = False
            if kind == "iso":
                d = _mk(int(g[0]), int(g[1]), int(g[2]))
            elif kind == "num":
                a, b = int(g[0]), int(g[1])
                d = _mk(_year(g[2]), b, a)
                ambiguous = a <= 12 and b <= 12 and a != b
            elif kind == "dmy":
                d = _mk(_year(g[2]), _MONTHS[g[1][:3].lower()], int(g[0]))
            else:
                d = _mk(int(g[2]), _MONTHS[g[0][:3].lower()], int(g[1]))
            if d is not None and 2000 <= d.year <= 2100:
                if best is None or m.start() < best[0]:
                    best = (m.start(), d, ambiguous)
                break
    return None if best is None else (best[1], best[2])


# ------------------------------------------------------------------ patterns

_LABELLED_DATE = re.compile(r"\b(?:invoice\s*date|bill\s*date|dated?)\b(?!\s*of\s*supply)", re.I)
_DUE = re.compile(r"\b(?:due|expiry|expires?|delivery|dispatch|order)\s*date\b", re.I)
_INVOICE_NO = re.compile(
    r"\b(?:tax\s*)?(?:invoice|inv|bill|receipt|cash\s*memo|voucher)\s*(?:no|number|#)\b\.?\s*[:\-]?\s*"
    r"(?P<tok>[A-Za-z0-9/\-_.]{1,40})?",
    re.I,
)
_IN_WORDS = re.compile(r"\bin\s*words\b|\brupees\b.*\bonly\b", re.I)
_TOTAL_PRIORITY: list[re.Pattern[str]] = [
    re.compile(r"\bgrand\s*total\b", re.I),
    re.compile(
        r"\bnet\s*amount\b|\bnet\s*payable\b|\bamount\s*payable\b|\btotal\s*payable\b", re.I
    ),
    re.compile(r"\btotal\s*amount\b|\binvoice\s*total\b|\bbill\s*amount\b", re.I),
    re.compile(r"\btotal\b", re.I),
]
_TOTAL_EXCLUDE = re.compile(
    r"sub\s*-?\s*total|\btax|gst|\bqty\b|quantity|discount|\bitems?\b|taxable|cess|\bcgst|\bsgst",
    re.I,
)
_SUBTOTAL = re.compile(r"taxable\s*(?:value|amount)|sub\s*-?\s*total", re.I)
_COMPONENT = re.compile(r"\b(cgst|sgst|utgst|igst|cess)\b", re.I)
_RATE = re.compile(r"(\d{1,2}(?:\.\d{1,2})?)\s*%")
_TOTAL_TAX = re.compile(r"total\s*tax|gst\s*amount|tax\s*amount|total\s*gst", re.I)
_LABEL_LINE = re.compile(
    r"^(?:tax\s*invoice|invoice|bill\s*of\s*supply|cash\s*memo|cash\s*bill|receipt|original|"
    r"duplicate|triplicate|gstin|gst|phone|ph|tel|mobile|mob|email|e-mail|www|date|bill\s*no|"
    r"invoice\s*no|customer|name)\b",
    re.I,
)

W_LABELLED = 0.95
W_PATTERN = 0.7
W_VENDOR = 0.6
W_VENDOR_CORROBORATED = 0.9  # a GSTIN reads within the next 6 lines: a tax-invoice header


def _q(lines: list[Line], idx: list[int]) -> float:
    return sum(lines[i].confidence for i in idx) / len(idx)


def _last_money(text: str) -> Decimal | None:
    tokens = money_tokens(text)
    return tokens[-1] if tokens else None


def _amount_on(lines: list[Line], i: int, label_end: int = 0) -> tuple[Decimal, list[int]] | None:
    """Last money token on line i after the label; else the next line when it is only a number."""
    value = _last_money(lines[i].text[label_end:])
    if value is not None:
        return value, [i]
    if i + 1 < len(lines):
        nxt = lines[i + 1].text
        if re.fullmatch(r"[\s\d,.]+", nxt):
            value = _last_money(nxt)
            if value is not None:
                return value, [i, i + 1]
    return None


# --------------------------------------------------------------- extraction


def _find_gstins(lines: list[Line]) -> list[Gstin]:
    seen: list[str] = []
    for ln in lines:
        text = ln.text.upper()
        candidates = [m.group(0) for m in GSTIN_RE.finditer(text)]
        if "GST" in text:
            compact = re.sub(r"\s+", "", text)
            candidates += [m.group(0) for m in GSTIN_RE.finditer(compact)]
        for c in candidates:
            if c not in seen:
                seen.append(c)
    return [Gstin(g, gstin_checksum_valid(g)) for g in seen]


def _find_invoice_number(lines: list[Line]) -> Found | None:
    for i, ln in enumerate(lines):
        m = _INVOICE_NO.search(ln.text)
        if not m:
            continue
        tok, used = m.group("tok"), [i]
        if not tok and i + 1 < len(lines):
            nxt = re.match(r"\s*([A-Za-z0-9/\-_.]{1,40})", lines[i + 1].text)
            tok, used = (nxt.group(1) if nxt else None), [i, i + 1]
        if tok:
            tok = tok.strip(".-_:")
            if re.search(r"\d", tok):
                return Found(tok[:40], round(W_LABELLED * _q(lines, used), 3))
    return None


def _find_date(lines: list[Line], warnings: list[str]) -> Found | None:
    hit: tuple[date, bool, float] | None = None
    for i, ln in enumerate(lines):
        if _DUE.search(ln.text):
            continue
        m = _LABELLED_DATE.search(ln.text)
        if not m:
            continue
        found = find_date(ln.text[m.end() :])
        used = [i]
        if found is None and i + 1 < len(lines) and not ln.text[m.end() :].strip(" :-"):
            found, used = find_date(lines[i + 1].text), [i, i + 1]
        if found:
            hit = (found[0], found[1], W_LABELLED * _q(lines, used))
            break
    if hit is None:
        for i, ln in enumerate(lines):
            if _DUE.search(ln.text):
                continue
            found = find_date(ln.text)
            if found:
                hit = (found[0], found[1], W_PATTERN * _q(lines, [i]))
                break
    if hit is None:
        return None
    if hit[1]:
        warnings.append("RECEIPT_DATE_AMBIGUOUS")
    return Found(hit[0].isoformat(), round(hit[2], 3))


def _find_total(lines: list[Line], warnings: list[str]) -> Found | None:
    for pri, pat in enumerate(_TOTAL_PRIORITY):
        cands: list[tuple[Decimal, list[int]]] = []
        for i, ln in enumerate(lines):
            if _IN_WORDS.search(ln.text):
                continue
            m = pat.search(ln.text)
            if not m or (pri == len(_TOTAL_PRIORITY) - 1 and _TOTAL_EXCLUDE.search(ln.text)):
                continue
            got = _amount_on(lines, i, m.end())
            if got:
                cands.append(got)
        if cands:
            values = {c[0] for c in cands}
            if len(values) > 1:
                warnings.append("RECEIPT_MULTIPLE_TOTALS")
            best = max(cands, key=lambda c: c[0])
            return Found(fmt(best[0]), round(W_LABELLED * _q(lines, best[1]), 3))
    return None


def _find_subtotal(lines: list[Line]) -> Found | None:
    for i, ln in enumerate(lines):
        m = _SUBTOTAL.search(ln.text)
        if m and not _IN_WORDS.search(ln.text):
            got = _amount_on(lines, i, m.end())
            if got:
                return Found(fmt(got[0]), round(W_LABELLED * _q(lines, got[1]), 3))
    return None


def _find_taxes(lines: list[Line]) -> tuple[dict[str, Decimal], dict[str, Decimal], list[int]]:
    amounts: dict[str, Decimal] = {}
    rates: dict[str, Decimal] = {}
    used: list[int] = []
    for i, ln in enumerate(lines):
        ms = list(_COMPONENT.finditer(ln.text))
        for k, m in enumerate(ms):
            seg = ln.text[m.end() : ms[k + 1].start() if k + 1 < len(ms) else len(ln.text)]
            name = m.group(1).lower()
            name = "sgst" if name == "utgst" else name
            rate = _RATE.search(seg)
            if rate and name not in rates:
                rates[name] = Decimal(rate.group(1))
            amount = _last_money(seg)
            if amount is not None:
                if name not in amounts or amount > amounts[name]:
                    amounts[name] = amount
                used.append(i)
    return amounts, rates, used


def _is_header(text: str) -> bool:
    return bool(_LABEL_LINE.match(text.strip().strip("*-_=# ")))


def _find_vendor(lines: list[Line], gstins: list[Gstin]) -> Found | None:
    page1 = [(i, ln) for i, ln in enumerate(lines) if ln.page == 1][:6]
    for pos, (_, ln) in enumerate(page1):
        text = ln.text.strip()
        letters = sum(c.isalpha() for c in text)
        if letters < 3 or _is_header(text) or GSTIN_RE.search(text.upper()):
            continue
        if sum(c.isdigit() for c in text) >= 0.5 * len(text.replace(" ", "")):
            continue
        near = " ".join(x.text for _, x in page1[pos : pos + 7]).upper()
        corroborated = any(g.value in near.replace(" ", "") or g.value in near for g in gstins)
        weight = W_VENDOR_CORROBORATED if corroborated else W_VENDOR
        return Found(text[:120], round(weight * ln.confidence, 3))
    return None


def extract_fields(raw_lines: list[Line]) -> Extracted:
    lines = [Line(n, ln.confidence, ln.page) for ln in raw_lines if (n := normalise(ln.text))]
    out = Extracted()
    out.gstins = _find_gstins(lines)
    out.invoice_number = _find_invoice_number(lines)
    out.date = _find_date(lines, out.warnings)
    out.total = _find_total(lines, out.warnings)
    out.subtotal = _find_subtotal(lines)
    out.vendor = _find_vendor(lines, out.gstins)

    amounts, rates, used = _find_taxes(lines)
    out.cgst = fmt(amounts["cgst"]) if "cgst" in amounts else None
    out.sgst = fmt(amounts["sgst"]) if "sgst" in amounts else None
    out.igst = fmt(amounts["igst"]) if "igst" in amounts else None
    out.cess = fmt(amounts["cess"]) if "cess" in amounts else None
    if "cgst" in rates and "sgst" in rates and "igst" not in rates:
        out.tax_rate = fmt(rates["cgst"] + rates["sgst"])
    elif "igst" in rates and "cgst" not in rates and "sgst" not in rates:
        out.tax_rate = fmt(rates["igst"])
    if amounts:
        out.tax_amount = Found(
            fmt(sum(amounts.values(), _ZERO)), round(W_LABELLED * _q(lines, sorted(set(used))), 3)
        )
    else:
        for i, ln in enumerate(lines):
            m = _TOTAL_TAX.search(ln.text)
            if m:
                got = _amount_on(lines, i, m.end())
                if got:
                    out.tax_amount = Found(fmt(got[0]), round(W_LABELLED * _q(lines, got[1]), 3))
                    break

    if out.subtotal and out.tax_amount and out.total:
        diff = (
            Decimal(out.subtotal.value) + Decimal(out.tax_amount.value) - Decimal(out.total.value)
        )
        if abs(diff) > Decimal("1.00"):
            out.warnings.append("RECEIPT_TAX_MISMATCH")
            out.total = Found(out.total.value, round(out.total.confidence * 0.8, 3))
    if any(not g.checksum_valid for g in out.gstins):
        out.warnings.append("RECEIPT_GSTIN_CHECKSUM_FAILED")
    out.confidence = round(
        min(
            out.vendor.confidence if out.vendor else 0.0,
            out.date.confidence if out.date else 0.0,
            out.total.confidence if out.total else 0.0,
        ),
        3,
    )
    if out.confidence < 0.5:
        out.warnings.append("RECEIPT_LOW_CONFIDENCE")
    return out
