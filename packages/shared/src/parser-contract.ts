import { z } from 'zod';

/**
 * The Node half of the parser service contract (HANDOFF §6.4).
 *
 * This file and `Backend/parser/app/models.py` describe the SAME shapes and must
 * move together — contract drift is the main failure mode of a two-language backend.
 * `fixtures/parser-sample.json` is validated against both definitions by a contract
 * test, so a change on one side without the other fails the build.
 *
 * v1.1 (T-0401): per-row page/channel/counterparty/sourceRow, tightened money strings,
 * richer statement meta, column mapping for spreadsheets/CSV, typed error envelope.
 * The path and PARSER_CONTRACT_VERSION stay 'v1'.
 *
 * v1.2 (T-1502, receipt section only, additive): gstins, subtotal, cgst/sgst/igst/cess,
 * fieldConfidence, pageCount, ocrUsed; error codes OCR_UNAVAILABLE and NO_TEXT_FOUND;
 * RECEIPT_WARNING_CODES.
 *
 * Money crosses the wire as a STRING, never a number: JSON numbers are IEEE floats
 * and money is never a float (HANDOFF §9.7). Node parses these with decimal.js.
 */

export const PARSER_CONTRACT_VERSION = 'v1';

/** A decimal amount as a plain string, e.g. "1250.00". Empty column → null. */
export const decimalString = z
  .string()
  .regex(/^-?\d+(\.\d{1,4})?$/, 'must be a decimal string such as "1250.00"');

/** ISO date, no time component — bank statements are day-grained. */
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD');

/** How sure the extractor is about a row or field. 1 = certain. */
export const confidence = z.number().min(0).max(1);

export const fileType = z.enum(['pdf', 'image', 'xlsx', 'xls', 'csv']);
export type FileType = z.infer<typeof fileType>;

/**
 * Node sends a storage path, not file bytes: both services read the same local
 * directory in development (HANDOFF §6.4). Exactly one of the two must be present.
 */
const fileSource = z
  .object({
    filePath: z.string().min(1).optional(),
    fileUrl: z.string().url().optional(),
  })
  .refine(
    (value) => Boolean(value.filePath) !== Boolean(value.fileUrl),
    'provide exactly one of filePath or fileUrl',
  );

// ---------------------------------------------------------------- statement

/** A positive money amount, at most 2 decimals — a debit or credit column. */
export const moneyAmountString = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/, 'must be a positive decimal string with at most 2 decimals')
  .refine((v) => !/^0+(\.0+)?$/.test(v), 'must be greater than zero');

/** A signed balance, at most 2 decimals. Overdrawn = negative (a "Dr" balance). */
export const signedMoneyString = z
  .string()
  .regex(/^-?\d+(\.\d{1,2})?$/, 'must be a decimal string with at most 2 decimals');

/** Payment rail read from the narration. `bank` = bank-originated (charges, interest, GST, TDS, SMS/AMC fees). */
export const statementChannel = z.enum([
  'upi',
  'neft',
  'imps',
  'rtgs',
  'nach',
  'cheque',
  'cash',
  'bank',
  'transfer',
  'other',
]);
export type StatementChannel = z.infer<typeof statementChannel>;

/** A user- or Node-supplied column mapping, by HEADER TEXT (stable across files from the same bank). */
export const columnMapping = z.object({
  /** Exact sheet name; null = every visible sheet whose header row matches. Ignored for CSV. */
  sheetName: z.string().min(1).nullable(),
  headers: z
    .object({
      date: z.string().min(1),
      narration: z.string().min(1),
      reference: z.string().min(1).optional(),
      debit: z.string().min(1).optional(),
      credit: z.string().min(1).optional(),
      /** Single signed/indicated amount column. */
      amount: z.string().min(1).optional(),
      /** Indicator column for `amount`. */
      drCr: z.string().min(1).optional(),
      balance: z.string().min(1).optional(),
    })
    .refine(
      (h) => Boolean(h.debit || h.credit) !== Boolean(h.amount),
      'map either debit/credit columns or one amount column',
    )
    .refine((h) => !h.drCr || Boolean(h.amount), 'drCr requires amount'),
  /** How to read the `amount` column's sign when no drCr column is mapped. */
  amountSign: z.enum(['negative_is_debit', 'negative_is_credit']).optional(),
  /** Text-date order. 'auto' = ISO if year-first, otherwise day-first unless the data proves month-first. */
  dateOrder: z.enum(['auto', 'DMY', 'MDY', 'YMD']).default('auto'),
});
export type ColumnMapping = z.infer<typeof columnMapping>;

/**
 * What the parser saw, so the UI can ask the user to map.
 * Bounded: <= 10 sheets, 3 candidates each, 30 columns, 5 sample rows, cells <= 100 chars.
 */
export const columnMappingDetails = z.object({
  sheets: z.array(
    z.object({
      /** Null for CSV. */
      name: z.string().nullable(),
      candidates: z.array(
        z.object({ headerRow: z.number().int().min(1), headers: z.array(z.string()) }),
      ),
      /** Raw cell text under the best candidate. */
      sampleRows: z.array(z.array(z.string())),
    }),
  ),
});
export type ColumnMappingDetails = z.infer<typeof columnMappingDetails>;

export const extractStatementRequest = fileSource.and(
  z
    .object({
      fileType,
      /** Optional hint from the bank account on record; the parser may still detect otherwise. */
      bankHint: z.string().min(1).optional(),
      /** PDF only. Password-protected statements are common in India (PDF sent by the bank). */
      password: z.string().optional(),
      /** Spreadsheets and CSV only: remembered or user-submitted mapping (M2-D18). */
      columnMapping: columnMapping.optional(),
    })
    .refine((r) => r.columnMapping === undefined || r.fileType !== 'pdf', {
      message: 'columnMapping applies to spreadsheets and CSV only',
      path: ['columnMapping'],
    })
    .refine((r) => r.password === undefined || r.fileType === 'pdf', {
      message: 'password applies to PDF only',
      path: ['password'],
    }),
);
export type ExtractStatementRequest = z.infer<typeof extractStatementRequest>;

export const statementRow = z
  .object({
    date: isoDate,
    /** As printed, continuation lines joined with a single space. */
    narration: z.string().min(1),
    reference: z.string().nullable(),
    debit: moneyAmountString.nullable(),
    credit: moneyAmountString.nullable(),
    balance: signedMoneyString.nullable(),
    confidence,
    /** 1-based page the row starts on. For spreadsheets, the 1-based sheet index. */
    page: z.number().int().min(1),
    /** Payment rail detected from the narration (M2-D2 revised). */
    channel: statementChannel,
    /** Counterparty name as it appears in the narration, original casing, trimmed. Null = none found. */
    counterpartyName: z.string().min(1).nullable(),
    /** UPI VPA found in the narration, lower-cased (e.g. "9876543210@ybl"). Null = none. */
    counterpartyVpa: z.string().min(3).nullable(),
    /** 1-based sheet row / CSV line the transaction starts on. Null for PDF. */
    sourceRow: z.number().int().min(1).nullable(),
  })
  .refine(
    (r) => (r.debit === null) !== (r.credit === null),
    'exactly one of debit or credit must be set',
  );
export type StatementRow = z.infer<typeof statementRow>;

export const statementMeta = z.object({
  /** IFSC bank code, e.g. "HDFC". */
  bankDetected: z.string().nullable(),
  /** PDF pages, or sheets used for a spreadsheet (CSV = 1). */
  pageCount: z.number().int().nonnegative(),
  /** Which extractor ran, e.g. "digital_pdf:generic", "spreadsheet:generic", "csv:generic". */
  parserUsed: z.string(),
  /** Anything the parser noticed but did not silently fix. Never hidden from the user. */
  warnings: z.array(z.string()),
  openingBalance: signedMoneyString.nullable(),
  closingBalance: signedMoneyString.nullable(),
  periodFrom: isoDate.nullable(),
  periodTo: isoDate.nullable(),
  /** As printed on the statement, possibly masked ("XXXXXX1234"). */
  accountNumber: z.string().nullable(),
  /** The mapping actually applied (auto-detected or supplied). Null for PDF. */
  appliedMapping: columnMapping.nullable(),
});
export type StatementMeta = z.infer<typeof statementMeta>;

export const extractStatementResponse = z.object({
  rows: z.array(statementRow),
  meta: statementMeta,
});
export type ExtractStatementResponse = z.infer<typeof extractStatementResponse>;

export const parserErrorCode = z.enum([
  'INVALID_REQUEST', // 400 — malformed request body
  'FILE_NOT_FOUND', // 422 — missing, or outside FILE_STORAGE_PATH
  'UNSUPPORTED_FILE_TYPE', // 422 — fileType "image", or a fileUrl (local storage only in v1)
  'UNREADABLE_FILE', // 422 — corrupt, or not the declared type
  'PASSWORD_REQUIRED', // 422 — encrypted, no password sent
  'PASSWORD_INCORRECT', // 422 — encrypted, the password did not open it
  'SCANNED_PDF_UNSUPPORTED', // 422 — no usable text layer
  'NO_TRANSACTIONS_FOUND', // 422 — no transaction table recognised
  'TOO_MANY_PAGES', // 422 — over STATEMENT_MAX_PAGES (500)
  // Spreadsheets and CSV
  'COLUMN_MAPPING_REQUIRED', // 422 — no header row could be auto-mapped; `details` describes what was found
  'COLUMN_MAPPING_INVALID', // 422 — a columnMapping was sent but its labels/sheet were not found
  'SPREADSHEET_ENCRYPTED', // 422 — password-protected workbook (unsupported in v1)
  'TOO_MANY_ROWS', // 422 — over 50,000 data rows
  // Receipts (v1.2)
  'OCR_UNAVAILABLE', // 422 — the file needs OCR and no engine is loaded
  'NO_TEXT_FOUND', // 422 — nothing readable on the receipt
]);
export type ParserErrorCode = z.infer<typeof parserErrorCode>;

export const parserErrorResponse = z.object({
  error: z.object({
    code: parserErrorCode,
    message: z.string(),
    /** Present only for COLUMN_MAPPING_REQUIRED / COLUMN_MAPPING_INVALID. */
    details: columnMappingDetails.optional(),
  }),
});
export type ParserErrorResponse = z.infer<typeof parserErrorResponse>;

// ------------------------------------------------------------------ receipt

export const extractReceiptRequest = fileSource.and(z.object({ fileType }));
export type ExtractReceiptRequest = z.infer<typeof extractReceiptRequest>;

/** Warning codes a receipt response may carry (mirrors RECEIPT_WARNING_CODES in models.py). */
export const RECEIPT_WARNING_CODES = [
  'RECEIPT_PAGES_TRUNCATED',
  'RECEIPT_DATE_AMBIGUOUS',
  'RECEIPT_MULTIPLE_TOTALS',
  'RECEIPT_TAX_MISMATCH',
  'RECEIPT_GSTIN_CHECKSUM_FAILED',
  'RECEIPT_LOW_CONFIDENCE',
] as const;

/** v1.2: everything printed on the document; it decides nothing (HANDOFF §6.4). */
export const extractReceiptResponse = z.object({
  vendor: z.string().nullable(),
  date: isoDate.nullable(),
  total: decimalString.nullable(),
  taxAmount: decimalString.nullable(),
  taxRate: decimalString.nullable(),
  invoiceNumber: z.string().nullable(),
  confidence,
  warnings: z.array(z.string()),
  // v1.2 additions
  /** Every GSTIN read, in document order. The parser does not say whose each is. */
  gstins: z.array(z.object({ value: z.string(), checksumValid: z.boolean() })),
  subtotal: decimalString.nullable(),
  cgst: decimalString.nullable(),
  sgst: decimalString.nullable(),
  igst: decimalString.nullable(),
  cess: decimalString.nullable(),
  fieldConfidence: z.object({
    vendor: confidence.nullable(),
    date: confidence.nullable(),
    total: confidence.nullable(),
    taxAmount: confidence.nullable(),
    invoiceNumber: confidence.nullable(),
    subtotal: confidence.nullable(),
  }),
  pageCount: z.number().int().min(1),
  ocrUsed: z.boolean(),
});
export type ExtractReceiptResponse = z.infer<typeof extractReceiptResponse>;

// ------------------------------------------------------------------ GSTR-2B (T-1904)

/** Only fileType 'xlsx' is accepted; anything else is refused as UNSUPPORTED_FILE_TYPE. */
export const extractGstr2bRequest = fileSource.and(z.object({ fileType }));
export type ExtractGstr2bRequest = z.infer<typeof extractGstr2bRequest>;

export const gstr2bSection = z.enum(['b2b', 'b2ba', 'cdnr', 'cdnra']);
export const gstr2bDocType = z.enum(['invoice', 'credit_note', 'debit_note']);
export const GSTR2B_WARNING_CODES = [
  'HEADER_NOT_FOUND',
  'ROW_SKIPPED',
  'AMOUNT_UNREADABLE',
  'DATE_UNREADABLE',
] as const;
/** Month and year as MMYYYY, e.g. "092024". */
const monthPeriod = z.string().regex(/^(0[1-9]|1[0-2])\d{4}$/, 'must be MMYYYY');

/** One supplier document; the 2B Excel repeats it once per tax rate and the parser sums them. */
export const gstr2bExtractedRow = z.object({
  section: gstr2bSection,
  docType: gstr2bDocType,
  supplierGstin: z.string().min(1),
  supplierName: z.string().nullable(),
  docNumber: z.string().min(1),
  docDate: isoDate,
  originalDocNumber: z.string().nullable(),
  originalDocDate: isoDate.nullable(),
  /** Two-digit state code; null when the cell was neither a code nor a known state name. */
  placeOfSupply: z
    .string()
    .regex(/^\d{2}$/)
    .nullable(),
  reverseCharge: z.boolean(),
  itcAvailable: z.boolean(),
  itcUnavailableReason: z.string().nullable(),
  invoiceType: z.string().nullable(),
  invoiceValue: signedMoneyString,
  taxable: signedMoneyString,
  igst: signedMoneyString,
  cgst: signedMoneyString,
  sgst: signedMoneyString,
  cess: signedMoneyString,
  supplierPeriod: monthPeriod.nullable(),
  supplierFilingDate: isoDate.nullable(),
  /** 1-based sheet row of the first workbook row that made up this document. */
  sheetRow: z.number().int().min(1),
});
export type Gstr2bExtractedRow = z.infer<typeof gstr2bExtractedRow>;

export const gstr2bMeta = z.object({
  gstin: z.string().nullable(),
  returnPeriod: monthPeriod.nullable(),
  generatedOn: isoDate.nullable(),
  sheetsRead: z.array(z.string()),
  sheetsSkipped: z.array(z.string()),
  rowCount: z.number().int().nonnegative(),
  warnings: z.array(
    z.object({
      code: z.enum(GSTR2B_WARNING_CODES),
      sheet: z.string(),
      row: z.number().int().min(1).nullable(),
      detail: z.string(),
    }),
  ),
});
export type Gstr2bMeta = z.infer<typeof gstr2bMeta>;

export const extractGstr2bResponse = z.object({
  meta: gstr2bMeta,
  rows: z.array(gstr2bExtractedRow),
});
export type ExtractGstr2bResponse = z.infer<typeof extractGstr2bResponse>;

// ------------------------------------------------------------------- health

export const parserHealthResponse = z.object({
  status: z.literal('ok'),
  version: z.string(),
  contract: z.literal(PARSER_CONTRACT_VERSION),
  ocrEngine: z.string(),
});
export type ParserHealthResponse = z.infer<typeof parserHealthResponse>;

/** Route paths, so Node never hard-codes a string the Python side might rename. */
export const PARSER_ROUTES = {
  health: '/health',
  extractStatement: `/${PARSER_CONTRACT_VERSION}/extract/statement`,
  extractReceipt: `/${PARSER_CONTRACT_VERSION}/extract/receipt`,
  extractGstr2b: `/${PARSER_CONTRACT_VERSION}/extract/gstr2b`,
} as const;
