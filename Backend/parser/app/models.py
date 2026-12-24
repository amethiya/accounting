"""The Python half of the parser service contract (HANDOFF.md §6.4).

Contract v1.2 (T-1502, receipt section only, additive): gstins, subtotal, cgst/sgst/igst/cess,
fieldConfidence, pageCount, ocrUsed, error codes OCR_UNAVAILABLE and NO_TEXT_FOUND.

Contract v1.1 (T-0401): per-row page/channel/counterparty/sourceRow, tightened
money strings, richer statement meta, column mapping for spreadsheets/CSV and a
typed error envelope. The path and PARSER_CONTRACT_VERSION stay "v1".

This file and `packages/shared/src/parser-contract.ts` describe the SAME
shapes and must move together — contract drift is the main failure mode of
a two-language backend (HANDOFF.md §9, rule 14). Field names below are
snake_case in Python but serialise as camelCase on the wire via aliases, so
they match the Zod schema byte-for-byte in JSON.
`packages/shared/fixtures/parser-sample.json` is validated against both
definitions by a contract test (see tests/test_contract.py and
parser-contract.test.ts) — a change on one side without the other fails
the build.

Money crosses the wire as a decimal STRING, never a JSON number: JSON
numbers are IEEE floats and money is never a float (HANDOFF §9, rule 7).
Pydantic v2 does not coerce int/float into a `str` field by default, so a
money value sent as a number is rejected rather than silently stringified.
"""

from __future__ import annotations

from typing import Annotated, Any, ClassVar, Literal

from pydantic import (
    AfterValidator,
    AnyUrl,
    BaseModel,
    ConfigDict,
    Field,
    SerializerFunctionWrapHandler,
    StringConstraints,
    TypeAdapter,
    field_validator,
    model_serializer,
    model_validator,
)
from pydantic.alias_generators import to_camel

PARSER_CONTRACT_VERSION = "v1"

# --------------------------------------------------------------- primitives

#: A decimal amount as a plain string, e.g. "1250.00". Same regex as the Zod
#: side's `decimalString`. Still used by the receipt contract.
DecimalString = Annotated[str, StringConstraints(pattern=r"^-?\d+(\.\d{1,4})?$")]


def _greater_than_zero(value: str) -> str:
    if value.replace(".", "").strip("0") == "":
        raise ValueError("must be greater than zero")
    return value


#: A positive money amount, at most 2 decimals: a debit or credit column.
MoneyAmountString = Annotated[
    str,
    StringConstraints(pattern=r"^\d+(\.\d{1,2})?$"),
    AfterValidator(_greater_than_zero),
]

#: A signed balance, at most 2 decimals. Overdrawn = negative (a "Dr" balance).
SignedMoneyString = Annotated[str, StringConstraints(pattern=r"^-?\d+(\.\d{1,2})?$")]

#: ISO date, no time component: bank statements are day-grained.
IsoDate = Annotated[str, StringConstraints(pattern=r"^\d{4}-\d{2}-\d{2}$")]

#: How sure the extractor is about a row or field. 1 = certain.
Confidence = Annotated[float, Field(ge=0, le=1)]

FileType = Literal["pdf", "image", "xlsx", "xls", "csv"]

#: Payment rail read from the narration. `bank` = bank-originated charges.
StatementChannel = Literal[
    "upi", "neft", "imps", "rtgs", "nach", "cheque", "cash", "bank", "transfer", "other"
]

ParserErrorCode = Literal[
    "INVALID_REQUEST",
    "FILE_NOT_FOUND",
    "UNSUPPORTED_FILE_TYPE",
    "UNREADABLE_FILE",
    "PASSWORD_REQUIRED",
    "PASSWORD_INCORRECT",
    "SCANNED_PDF_UNSUPPORTED",
    "NO_TRANSACTIONS_FOUND",
    "TOO_MANY_PAGES",
    "COLUMN_MAPPING_REQUIRED",
    "COLUMN_MAPPING_INVALID",
    "SPREADSHEET_ENCRYPTED",
    "TOO_MANY_ROWS",
    "OCR_UNAVAILABLE",
    "NO_TEXT_FOUND",
]

_url_adapter: TypeAdapter[AnyUrl] = TypeAdapter(AnyUrl)


class CamelModel(BaseModel):
    """Base model: snake_case in Python, camelCase on the wire.

    `populate_by_name=True` means model construction also accepts the
    Python field name, so application code can build these with normal
    snake_case kwargs while still emitting camelCase JSON.

    `extra="forbid"` makes any field that exists on one side of the contract but
    not the other a validation failure (the contract test then catches drift).
    """

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


def _reject_explicit_null(data: Any, names: tuple[str, ...]) -> None:
    """Zod's `.optional()` accepts a missing key but rejects an explicit null; so do we."""
    if isinstance(data, dict):
        for name in names:
            for key in (name, to_camel(name)):
                if key in data and data[key] is None:
                    raise ValueError(f"{to_camel(name)} must not be null (omit it instead)")


class _OmitNoneModel(CamelModel):
    """A model whose listed optional keys are OMITTED (not null) when unset.

    Zod's `.optional()` accepts a missing key but rejects `null`, so the keys in
    `_omit_when_none` must not appear on the wire when they have no value.
    """

    _omit_when_none: ClassVar[tuple[str, ...]] = ()
    #: Extra fields with a default that also reject an explicit null (Zod `.default()`).
    _reject_null_extra: ClassVar[tuple[str, ...]] = ()

    @model_validator(mode="before")
    @classmethod
    def _no_explicit_null(cls, data: Any) -> Any:
        _reject_explicit_null(data, cls._omit_when_none + cls._reject_null_extra)
        return data

    @model_serializer(mode="wrap")
    def _drop_unset(self, handler: SerializerFunctionWrapHandler) -> dict[str, Any]:
        data: dict[str, Any] = handler(self)
        for name in self._omit_when_none:
            for key in (name, to_camel(name)):
                if key in data and data[key] is None:
                    del data[key]
        return data


# ---------------------------------------------------------------- file source


class FileSourceRequest(CamelModel):
    """Mirrors the Zod `fileSource` schema: exactly one of filePath/fileUrl.

    Node sends a storage path, not file bytes: both services read the same
    local directory in development (HANDOFF §6.4).
    """

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="ignore")

    file_path: str | None = Field(default=None, min_length=1)
    file_url: str | None = Field(default=None, min_length=1)

    @field_validator("file_url")
    @classmethod
    def _file_url_is_a_url(cls, value: str | None) -> str | None:
        if value is not None:
            try:
                _url_adapter.validate_python(value)
            except Exception as exc:
                raise ValueError("fileUrl must be a valid URL") from exc
        return value

    @model_validator(mode="after")
    def _exactly_one_source(self) -> FileSourceRequest:
        if bool(self.file_path) == bool(self.file_url):
            raise ValueError("provide exactly one of filePath or fileUrl")
        return self


# ------------------------------------------------------------ column mapping


class ColumnMappingHeaders(_OmitNoneModel):
    """Header TEXT per logical column. Optional keys are omitted when unset."""

    _omit_when_none: ClassVar[tuple[str, ...]] = (
        "reference",
        "debit",
        "credit",
        "amount",
        "dr_cr",
        "balance",
    )

    date: str = Field(min_length=1)
    narration: str = Field(min_length=1)
    reference: str | None = Field(default=None, min_length=1)
    debit: str | None = Field(default=None, min_length=1)
    credit: str | None = Field(default=None, min_length=1)
    #: Single signed/indicated amount column.
    amount: str | None = Field(default=None, min_length=1)
    #: Indicator column for `amount`.
    dr_cr: str | None = Field(default=None, min_length=1)
    balance: str | None = Field(default=None, min_length=1)

    @model_validator(mode="after")
    def _one_amount_scheme(self) -> ColumnMappingHeaders:
        if bool(self.debit or self.credit) == bool(self.amount):
            raise ValueError("map either debit/credit columns or one amount column")
        if self.dr_cr and not self.amount:
            raise ValueError("drCr requires amount")
        return self


class ColumnMapping(_OmitNoneModel):
    """A user- or Node-supplied column mapping, by HEADER TEXT."""

    _omit_when_none: ClassVar[tuple[str, ...]] = ("amount_sign",)
    _reject_null_extra: ClassVar[tuple[str, ...]] = ("date_order",)

    #: Exact sheet name; null = every visible sheet whose header row matches.
    sheet_name: str | None = Field(min_length=1)
    headers: ColumnMappingHeaders
    #: How to read the `amount` column's sign when no drCr column is mapped.
    amount_sign: Literal["negative_is_debit", "negative_is_credit"] | None = None
    date_order: Literal["auto", "DMY", "MDY", "YMD"] = "auto"


class MappingCandidate(CamelModel):
    header_row: Annotated[int, Field(ge=1)]
    headers: list[str]


class MappingSheetDetails(CamelModel):
    #: Null for CSV.
    name: str | None
    candidates: list[MappingCandidate]
    #: Raw cell text under the best candidate.
    sample_rows: list[list[str]]


class ColumnMappingDetails(CamelModel):
    """What the parser saw, so the UI can ask the user to map. Bounded."""

    sheets: list[MappingSheetDetails]


# ---------------------------------------------------------------- statement


class ExtractStatementRequest(FileSourceRequest):
    file_type: FileType
    #: Optional hint from the bank account on record (IFSC bank code).
    bank_hint: str | None = Field(default=None, min_length=1)
    #: PDF only. Password-protected statements are common in India.
    password: str | None = None
    #: Spreadsheets and CSV only: remembered or user-submitted mapping (M2-D18).
    column_mapping: ColumnMapping | None = None

    @model_validator(mode="before")
    @classmethod
    def _no_explicit_null(cls, data: Any) -> Any:
        _reject_explicit_null(
            data,
            ("file_path", "file_url", "bank_hint", "password", "column_mapping"),
        )
        return data

    @model_validator(mode="after")
    def _type_specific_options(self) -> ExtractStatementRequest:
        if self.column_mapping is not None and self.file_type == "pdf":
            raise ValueError("columnMapping applies to spreadsheets and CSV only")
        if self.password is not None and self.file_type != "pdf":
            raise ValueError("password applies to PDF only")
        return self


class StatementRow(CamelModel):
    date: IsoDate
    #: As printed, continuation lines joined.
    narration: str = Field(min_length=1)
    reference: str | None
    debit: MoneyAmountString | None
    credit: MoneyAmountString | None
    balance: SignedMoneyString | None
    confidence: Confidence
    #: 1-based page the row starts on. For spreadsheets, the 1-based sheet index.
    page: Annotated[int, Field(ge=1)]
    #: Payment rail detected from the narration (M2-D2 revised).
    channel: StatementChannel
    #: Counterparty name as it appears in the narration, original casing.
    counterparty_name: str | None = Field(min_length=1)
    #: UPI VPA found in the narration, lower-cased.
    counterparty_vpa: str | None = Field(min_length=3)
    #: 1-based sheet row / CSV line the transaction starts on. Null for PDF.
    source_row: Annotated[int, Field(ge=1)] | None

    @model_validator(mode="after")
    def _exactly_one_side(self) -> StatementRow:
        if (self.debit is None) == (self.credit is None):
            raise ValueError("exactly one of debit or credit must be set")
        return self


class StatementMeta(CamelModel):
    #: IFSC bank code, e.g. "HDFC".
    bank_detected: str | None
    #: PDF pages, or sheets used for a spreadsheet (CSV = 1).
    page_count: Annotated[int, Field(ge=0)]
    #: Which extractor ran, e.g. "digital_pdf:generic", "spreadsheet:generic".
    parser_used: str
    #: Anything the parser noticed but did not silently fix.
    warnings: list[str]
    opening_balance: SignedMoneyString | None
    closing_balance: SignedMoneyString | None
    period_from: IsoDate | None
    period_to: IsoDate | None
    #: As printed on the statement, possibly masked.
    account_number: str | None
    #: The mapping actually applied. Null for PDF.
    applied_mapping: ColumnMapping | None


class ExtractStatementResponse(CamelModel):
    rows: list[StatementRow]
    meta: StatementMeta


class ParserErrorBody(_OmitNoneModel):
    _omit_when_none: ClassVar[tuple[str, ...]] = ("details",)

    code: ParserErrorCode
    message: str
    #: Present only for COLUMN_MAPPING_REQUIRED / COLUMN_MAPPING_INVALID.
    details: ColumnMappingDetails | None = None


class ParserErrorResponse(CamelModel):
    error: ParserErrorBody


# ------------------------------------------------------------------ receipt


class ExtractReceiptRequest(FileSourceRequest):
    file_type: FileType


#: Warning codes a receipt response may carry (mirrors RECEIPT_WARNING_CODES in the Zod file).
RECEIPT_WARNING_CODES: tuple[str, ...] = (
    "RECEIPT_PAGES_TRUNCATED",
    "RECEIPT_DATE_AMBIGUOUS",
    "RECEIPT_MULTIPLE_TOTALS",
    "RECEIPT_TAX_MISMATCH",
    "RECEIPT_GSTIN_CHECKSUM_FAILED",
    "RECEIPT_LOW_CONFIDENCE",
)


class GstinReading(CamelModel):
    value: str
    checksum_valid: bool


class ReceiptFieldConfidence(CamelModel):
    vendor: Confidence | None
    date: Confidence | None
    total: Confidence | None
    tax_amount: Confidence | None
    invoice_number: Confidence | None
    subtotal: Confidence | None


class ExtractReceiptResponse(CamelModel):
    vendor: str | None
    date: IsoDate | None
    total: DecimalString | None
    tax_amount: DecimalString | None
    tax_rate: DecimalString | None
    invoice_number: str | None
    confidence: Confidence
    warnings: list[str]
    # v1.2
    gstins: list[GstinReading]
    subtotal: DecimalString | None
    cgst: DecimalString | None
    sgst: DecimalString | None
    igst: DecimalString | None
    cess: DecimalString | None
    field_confidence: ReceiptFieldConfidence
    page_count: Annotated[int, Field(ge=1)]
    ocr_used: bool


# ------------------------------------------------------------------- GSTR-2B (T-1904)


class ExtractGstr2bRequest(FileSourceRequest):
    #: Only "xlsx" is accepted; any other value is refused by the service as UNSUPPORTED_FILE_TYPE.
    file_type: FileType


Gstr2bSection = Literal["b2b", "b2ba", "cdnr", "cdnra"]
Gstr2bDocType = Literal["invoice", "credit_note", "debit_note"]
Gstr2bWarningCode = Literal[
    "HEADER_NOT_FOUND", "ROW_SKIPPED", "AMOUNT_UNREADABLE", "DATE_UNREADABLE"
]

#: Month and year as MMYYYY, e.g. "092024".
MonthPeriod = Annotated[str, StringConstraints(pattern=r"^(0[1-9]|1[0-2])\d{4}$")]


class Gstr2bExtractedRow(CamelModel):
    """One supplier document (the 2B Excel repeats it once per tax rate; summed here)."""

    section: Gstr2bSection
    doc_type: Gstr2bDocType
    supplier_gstin: Annotated[str, StringConstraints(min_length=1)]
    supplier_name: str | None
    doc_number: Annotated[str, StringConstraints(min_length=1)]
    doc_date: IsoDate
    original_doc_number: str | None
    original_doc_date: IsoDate | None
    #: Two-digit state code. Null when the cell holds neither a code nor a known state name.
    place_of_supply: Annotated[str, StringConstraints(pattern=r"^\d{2}$")] | None
    reverse_charge: bool
    itc_available: bool
    itc_unavailable_reason: str | None
    invoice_type: str | None
    invoice_value: SignedMoneyString
    taxable: SignedMoneyString
    igst: SignedMoneyString
    cgst: SignedMoneyString
    sgst: SignedMoneyString
    cess: SignedMoneyString
    supplier_period: MonthPeriod | None
    supplier_filing_date: IsoDate | None
    #: 1-based sheet row of the first workbook row that made up this document.
    sheet_row: Annotated[int, Field(ge=1)]


class Gstr2bWarning(CamelModel):
    code: Gstr2bWarningCode
    sheet: str
    row: Annotated[int, Field(ge=1)] | None
    detail: str


class Gstr2bMeta(CamelModel):
    gstin: str | None
    return_period: MonthPeriod | None
    generated_on: IsoDate | None
    sheets_read: list[str]
    sheets_skipped: list[str]
    row_count: Annotated[int, Field(ge=0)]
    warnings: list[Gstr2bWarning]


class ExtractGstr2bResponse(CamelModel):
    meta: Gstr2bMeta
    rows: list[Gstr2bExtractedRow]


# ------------------------------------------------------------------- health


class ParserHealthResponse(CamelModel):
    status: Literal["ok"]
    version: str
    contract: Literal["v1"]
    ocr_engine: str
