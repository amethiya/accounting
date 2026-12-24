import { z } from 'zod';

import { listQuery } from '../pagination.js';
import { importShopMapping, shopImportSummary } from './shops.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * M15 book imports (T-2101..T-2104): bring a business's old books in from Tally (XML) or a spreadsheet (BUSY, Miracle,
 * any other software). Upload, match, preview, confirm; an import is all or nothing and can be undone.
 */
export const BOOK_IMPORT_MAX_FILES = 5;
export const BOOK_IMPORT_XML_MAX_BYTES = 200 * 1024 * 1024;
export const BOOK_IMPORT_SHEET_MAX_BYTES = 10 * 1024 * 1024;
/** One import posts in a single transaction, so its size is capped. Import year by year beyond this. */
export const BOOK_IMPORT_MAX_VOUCHERS = 50_000;
/** Invoices and bills in one import: each is made in full, so they are capped lower than plain entries. */
export const BOOK_IMPORT_MAX_DOCUMENTS = 5_000;

/**
 * What an import brings in. `books`: old books, as plain entries. `documents`: sales and purchases from a sheet, as real
 * invoices and bills. `shops`: the monthly sales files of online shops. All three share the same steps and tables.
 */
export const IMPORT_PURPOSES = ['books', 'documents', 'shops'] as const;
export const importPurpose = z.enum(IMPORT_PURPOSES);
export type ImportPurpose = z.infer<typeof importPurpose>;
export const importPurposeQuery = z.object({ purpose: importPurpose.default('books') });

export const bookImportSource = z.enum(['tally_xml', 'spreadsheet']);
export type BookImportSource = z.infer<typeof bookImportSource>;

/**
 * queued -> reading -> ready -> import_queued -> importing -> completed -> undo_queued -> undoing -> undone.
 * `failed` = the files could not be read. A failed confirm goes back to `ready` with `errorCode` set: nothing was saved.
 */
export const BOOK_IMPORT_STATUSES = ['queued', 'reading', 'ready', 'import_queued', 'importing', 'completed', 'undo_queued', 'undoing', 'undone', 'failed', 'discarded'] as const;
export const bookImportStatus = z.enum(BOOK_IMPORT_STATUSES);
export type BookImportStatus = z.infer<typeof bookImportStatus>;
/** The states in which a worker holds the import; the web polls while in one. */
export const BOOK_IMPORT_BUSY: readonly BookImportStatus[] = ['queued', 'reading', 'import_queued', 'importing', 'undo_queued', 'undoing'];

/** The app's own account groups an unknown group or account can be placed under (`ledger_groups.system_key`). */
export const IMPORT_GROUP_KEYS = [
  'capital_account', 'reserves_surplus', 'loans_liability', 'secured_loans', 'unsecured_loans', 'bank_od_cc', 'current_liabilities',
  'sundry_creditors', 'duties_taxes', 'provisions', 'fixed_assets', 'investments', 'current_assets', 'stock_in_hand', 'sundry_debtors',
  'cash_in_hand', 'bank_accounts', 'loans_advances_asset', 'deposits_asset', 'suspense', 'sales_accounts', 'direct_income',
  'indirect_income', 'purchase_accounts', 'direct_expenses', 'indirect_expenses',
] as const;
export const importGroupKey = z.enum(IMPORT_GROUP_KEYS);
export type ImportGroupKey = z.infer<typeof importGroupKey>;

export const importVoucherType = z.enum(['journal', 'payment', 'receipt', 'contra', 'sales', 'purchase', 'debit_note', 'credit_note']);
export type ImportVoucherType = z.infer<typeof importVoucherType>;

// ---------------------------------------------------------------- spreadsheet columns

export const IMPORT_SHEET_KINDS = ['accounts', 'items', 'entries', 'sales', 'purchases', 'shop_sales', 'skip'] as const;
export const importSheetKind = z.enum(IMPORT_SHEET_KINDS);
export type ImportSheetKind = z.infer<typeof importSheetKind>;
/** What a sheet can hold in each kind of import. */
export const IMPORT_SHEET_KINDS_OF: Record<ImportPurpose, readonly ImportSheetKind[]> = {
  books: ['accounts', 'items', 'entries', 'skip'],
  documents: ['sales', 'purchases', 'skip'],
  shops: ['shop_sales', 'skip'],
};

const DOCUMENT_FIELDS = [
  'date', 'number', 'party', 'gstin', 'state', 'item', 'description', 'hsn', 'quantity', 'unit', 'rate', 'discountPercent', 'discount',
  'taxable', 'gstRate', 'igst', 'cgst', 'sgst', 'cess', 'lineTotal', 'documentTotal', 'dueDate', 'reference', 'notes', 'phone', 'email', 'address', 'city', 'pincode',
] as const;

export const IMPORT_SHEET_FIELDS = {
  accounts: ['name', 'group', 'mainGroup', 'opening', 'openingSide', 'openingDebit', 'openingCredit', 'gstin', 'state', 'pan', 'phone', 'email', 'address', 'city', 'pincode', 'creditDays', 'accountNumber', 'ifsc'],
  items: ['name', 'unit', 'hsn', 'gstRate', 'openingQty', 'openingRate', 'openingValue', 'saleRate', 'purchaseRate'],
  entries: ['date', 'type', 'number', 'account', 'debit', 'credit', 'amount', 'side', 'narration', 'reference'],
  sales: DOCUMENT_FIELDS,
  purchases: [...DOCUMENT_FIELDS, 'reverseCharge'],
  shop_sales: ['kind', 'date', 'number', 'noteDate', 'noteNumber', 'orderId', 'party', 'gstin', 'state', 'item', 'hsn', 'quantity', 'taxable', 'gstRate', 'igst', 'cgst', 'sgst', 'cess', 'lineTotal'],
  skip: [],
} as const satisfies Record<ImportSheetKind, readonly string[]>;
export type ImportSheetField = (typeof IMPORT_SHEET_FIELDS)[ImportSheetKind][number];

/** What must be matched before a sheet can be read. Entries also need either debit and credit, or amount and side. */
export const IMPORT_REQUIRED_FIELDS: Record<ImportSheetKind, readonly string[]> = {
  accounts: ['name', 'group'],
  items: ['name'],
  entries: ['date', 'account'],
  sales: ['date', 'party'],
  purchases: ['date', 'number', 'party'],
  shop_sales: ['date', 'state', 'taxable'],
  skip: [],
};

export const importSheetMapping = z.object({
  /** `<file number>:<sheet name>`, as the analysis lists it. */
  sheet: z.string().min(1).max(300),
  kind: importSheetKind,
  /** 1-based row that holds the column titles. */
  headerRow: z.number().int().min(1).max(200),
  /** field -> 0-based column. */
  columns: z.record(z.string().max(40), z.number().int().min(0).max(500)),
});
export type ImportSheetMapping = z.infer<typeof importSheetMapping>;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, VALIDATION_CODES.DATE_INVALID);

export const bookImportMapping = z.object({
  /** The day the opening balances belong to. Null = let the app work it out. */
  openingDate: isoDate.nullable(),
  includeOpenings: z.boolean(),
  includeItems: z.boolean(),
  includeEntries: z.boolean(),
  /** Unknown group name (lower case) -> the app's group. */
  groups: z.record(z.string().max(300), importGroupKey),
  /** Account used in entries but missing from the accounts (lower case) -> the app's group. */
  accounts: z.record(z.string().max(300), importGroupKey),
  /** Unknown voucher type (lower case) -> type. */
  voucherTypes: z.record(z.string().max(300), importVoucherType),
  sheets: z.array(importSheetMapping).max(50),
  /** `documents`: bring the invoices and bills in as drafts, to be checked one by one. */
  asDrafts: z.boolean().default(false),
  /** `shops`: which shop the files are from. */
  shop: importShopMapping.nullable().default(null),
});
export type BookImportMapping = z.infer<typeof bookImportMapping>;

export const DEFAULT_BOOK_IMPORT_MAPPING: BookImportMapping = {
  openingDate: null,
  includeOpenings: true,
  includeItems: true,
  includeEntries: true,
  groups: {},
  accounts: {},
  voucherTypes: {},
  sheets: [],
  asDrafts: false,
  shop: null,
};

export const updateBookImportMappingBody = z.object({ mapping: bookImportMapping, expectedVersion: z.number().int().min(1) });
export type UpdateBookImportMappingBody = z.infer<typeof updateBookImportMappingBody>;

export const confirmBookImportBody = z.object({
  expectedVersion: z.number().int().min(1),
  /** The person saw the rows with problems and chose to leave them out. */
  leaveOutProblems: z.boolean().default(false),
  /** `documents` only: keep them as drafts. */
  asDrafts: z.boolean().default(false),
});
export type ConfirmBookImportBody = z.infer<typeof confirmBookImportBody>;

export const undoBookImportBody = z.object({ expectedVersion: z.number().int().min(1), reason: z.string().trim().min(1).max(300) });
export type UndoBookImportBody = z.infer<typeof undoBookImportBody>;

// ---------------------------------------------------------------- issues

/** Something about one row. `error` rows cannot be imported; `warning` rows can. */
export const IMPORT_ISSUE_CODES = [
  // errors
  'GROUP_UNKNOWN', 'ACCOUNT_DUPLICATE', 'ACCOUNT_INACTIVE', 'AMOUNT_INVALID', 'DATE_INVALID', 'ENTRY_UNBALANCED', 'ENTRY_TOO_FEW_LINES',
  'ENTRY_TOO_MANY_LINES', 'ENTRY_TYPE_UNKNOWN', 'ENTRY_BEFORE_BOOKS_START', 'ENTRY_TOO_FAR_AHEAD', 'ENTRY_PERIOD_LOCKED', 'ENTRY_YEAR_CLOSED',
  'ENTRY_ACCOUNT_PROBLEM',
  // errors on an invoice, a bill or an online shop document
  'PARTY_MISSING', 'PARTY_INACTIVE', 'PARTY_GSTIN_INVALID', 'STATE_UNKNOWN', 'STATE_GSTIN_DIFFER', 'SUPPLIER_GSTIN_NEEDED', 'ITEM_HSN_NEEDED', 'ITEM_INACTIVE',
  'TAX_RATE_UNKNOWN', 'TAX_RATE_MISSING', 'TAX_KIND_DIFFERS', 'AMOUNT_MISSING', 'AMOUNT_NEGATIVE', 'QUANTITY_INVALID', 'NUMBER_MISSING', 'NUMBER_TOO_LONG',
  'NUMBER_USED', 'BILL_ENTERED', 'DOCUMENT_ROWS_DIFFER', 'DOCUMENT_TOO_MANY_LINES',
  // warnings
  'ACCOUNT_IN_OTHER_GROUP', 'OPENING_REPLACED', 'GSTIN_DROPPED', 'STATE_ASSUMED', 'CONTACT_DROPPED', 'BANK_DETAILS_MISSING', 'ITEM_HSN_MISSING',
  'ITEM_TAX_RATE_UNKNOWN', 'ITEM_OPENING_NEGATIVE', 'STOCK_NOT_READ', 'ENTRY_POSTED_AS_JOURNAL', 'ENTRY_NUMBER_REPEATED',
  'TOTAL_DIFFERS', 'NUMBER_OVER_GST_LIMIT', 'HSN_DROPPED', 'ITEM_NOT_NAMED', 'QUANTITY_ASSUMED', 'PARTY_NOT_NAMED', 'PARTY_BECOMES_BOTH', 'PARTY_GSTIN_ADDED',
  'PARTY_NAME_SHARED', 'SHOP_TAX_KIND_ODD', 'SHOP_RETURN_TAKEN_BACK',
] as const;
export const importIssueCode = z.enum(IMPORT_ISSUE_CODES);
export type ImportIssueCode = z.infer<typeof importIssueCode>;
export const importIssue = z.object({ code: importIssueCode, severity: z.enum(['error', 'warning']), params: z.record(z.string()).optional() });
export type ImportIssue = z.infer<typeof importIssue>;

/** Something about the whole import that stops the confirm step. */
export const importBlocker = z.enum(['NOTHING_TO_IMPORT', 'SHEETS_NEED_MATCHING', 'GROUPS_NEED_MATCHING', 'ACCOUNTS_NEED_MATCHING', 'VOUCHER_TYPES_NEED_MATCHING', 'TOO_MANY_ENTRIES', 'OPENINGS_LOCKED', 'OPENING_DATE_INVALID',
  'COMPANY_GST_MISSING', 'SHOP_NOT_CHOSEN', 'SHOPS_MIXED', 'SHOP_FILE_INCOMPLETE']);
export type ImportBlocker = z.infer<typeof importBlocker>;

export const importNotice = z.object({
  code: z.enum(['OPENINGS_DIFFER', 'BOOKS_START_FIXED', 'BOOKS_START_WILL_CHANGE', 'SKIPPED_CANCELLED', 'SKIPPED_NOT_ACCOUNTING', 'ALREADY_IMPORTED', 'STOCK_SWITCHED_OFF', 'STOCK_LEDGER_OPENING', 'BOOKS_HAVE_ENTRIES', 'NO_ACCOUNTS_IN_FILE', 'NO_ENTRIES_IN_FILE', 'COMPANY_NAME_DIFFERS', 'STOCK_COUNT_NOT_READ',
    'APP_GIVES_NUMBERS', 'SHOP_OTHER_GSTIN', 'SHOP_NUMBERS_MISSING', 'SHOP_GSTIN_MISSING', 'SHOP_CASHBACK_NOT_READ', 'SHOP_ROWS_NOT_SALES', 'SHOP_FORMAT_FROM_GUIDE']),
  params: z.record(z.string()).optional(),
});
export type ImportNotice = z.infer<typeof importNotice>;

// ---------------------------------------------------------------- views

export const IMPORT_ROW_KINDS = ['group', 'account', 'item', 'entry', 'invoice', 'bill', 'shop'] as const;
export const importRowKind = z.enum(IMPORT_ROW_KINDS);
export type ImportRowKind = z.infer<typeof importRowKind>;

const kindCounts = z.object({ total: z.number().int(), create: z.number().int(), match: z.number().int(), errors: z.number().int(), warnings: z.number().int() });
export type ImportKindCounts = z.infer<typeof kindCounts>;

const toMatch = z.object({ key: z.string(), name: z.string(), count: z.number().int(), chosen: z.string().nullable() });

export const bookImportSheetView = z.object({
  sheet: z.string(),
  fileName: z.string(),
  sheetName: z.string(),
  kind: importSheetKind,
  headerRow: z.number().int(),
  columns: z.record(z.number().int()),
  headers: z.array(z.string()),
  sample: z.array(z.array(z.string())),
  rowCount: z.number().int(),
  missing: z.array(z.string()),
});
export type BookImportSheetView = z.infer<typeof bookImportSheetView>;

const documentTotals = z.object({ count: z.number().int(), taxable: z.string(), tax: z.string(), total: z.string() });
export type ImportDocumentTotals = z.infer<typeof documentTotals>;

export const bookImportAnalysis = z.object({
  companyName: z.string().nullable(),
  counts: z.object({ group: kindCounts, account: kindCounts, item: kindCounts, entry: kindCounts, invoice: kindCounts.optional(), bill: kindCounts.optional(), shop: kindCounts.optional() }),
  entriesByType: z.array(z.object({ type: importVoucherType, count: z.number().int(), total: z.string() })),
  firstDate: z.string().nullable(),
  lastDate: z.string().nullable(),
  openingDate: z.string().nullable(),
  openingDebit: z.string(),
  openingCredit: z.string(),
  openingStock: z.string(),
  entryTotal: z.string(),
  groupsToMatch: z.array(toMatch),
  accountsToMatch: z.array(toMatch),
  voucherTypesToMatch: z.array(toMatch),
  sheets: z.array(bookImportSheetView),
  blockers: z.array(importBlocker),
  notices: z.array(importNotice),
  /** `documents`: what would be posted, by kind. */
  documents: z.object({ sales: documentTotals, purchases: documentTotals }).optional(),
  /** `shops`: the months and totals in the files. */
  shop: shopImportSummary.optional(),
});
export type BookImportAnalysis = z.infer<typeof bookImportAnalysis>;

export const bookImportView = z.object({
  id: z.string().uuid(),
  purpose: importPurpose,
  source: bookImportSource,
  status: bookImportStatus,
  version: z.number().int(),
  files: z.array(z.object({ name: z.string(), sizeBytes: z.number().int() })),
  mapping: bookImportMapping,
  analysis: bookImportAnalysis.nullable(),
  /** An `errors:reason.*` key; the import saved nothing. */
  errorCode: z.string().nullable(),
  errorParams: z.record(z.string()).nullable(),
  progressDone: z.number().int(),
  progressTotal: z.number().int(),
  result: z.object({ groups: z.number().int(), accounts: z.number().int(), items: z.number().int(), entries: z.number().int(), leftOut: z.number().int(), invoices: z.number().int().optional(), bills: z.number().int().optional(), drafts: z.number().int().optional(), shopDocuments: z.number().int().optional() }).nullable(),
  createdBy: z.object({ id: z.string().uuid(), name: z.string() }),
  createdAt: z.string(),
  completedAt: z.string().nullable(),
  undoneAt: z.string().nullable(),
});
export type BookImportView = z.infer<typeof bookImportView>;

export const bookImportListQuery = listQuery.pick({ page: true, pageSize: true }).extend({ purpose: importPurpose.default('books') });
export type BookImportListQuery = z.infer<typeof bookImportListQuery>;
const paged = { page: z.number().int(), pageSize: z.number().int(), total: z.number().int(), totalPages: z.number().int() };
export const bookImportListResponse = z.object({ data: z.array(bookImportView), ...paged });
export type BookImportListResponse = z.infer<typeof bookImportListResponse>;

export const bookImportRowsQuery = listQuery.pick({ page: true, pageSize: true, search: true }).extend({
  kind: importRowKind,
  show: z.enum(['all', 'errors', 'warnings']).default('all'),
});
export type BookImportRowsQuery = z.infer<typeof bookImportRowsQuery>;
export const bookImportRowView = z.object({
  id: z.string().uuid(),
  kind: importRowKind,
  title: z.string(),
  /** Group, account type or voucher number: a second line. */
  detail: z.string(),
  date: z.string().nullable(),
  amount: z.string().nullable(),
  side: z.enum(['dr', 'cr']).nullable(),
  action: z.enum(['create', 'match', 'skip']),
  issues: z.array(importIssue),
  /** The created or matched record, once imported. */
  targetId: z.string().uuid().nullable(),
  lines: z.array(z.object({ account: z.string(), debit: z.string(), credit: z.string() })),
  /** The lines of an invoice, a bill or a shop document. */
  items: z.array(z.object({ item: z.string(), hsn: z.string().nullable(), quantity: z.string(), gstRate: z.string(), taxable: z.string(), tax: z.string() })).default([]),
});
export type BookImportRowView = z.infer<typeof bookImportRowView>;
export const bookImportRowsResponse = z.object({ data: z.array(bookImportRowView), ...paged });
export type BookImportRowsResponse = z.infer<typeof bookImportRowsResponse>;

export const bookImportIdParams = z.object({ id: z.string().uuid() });

// ---------------------------------------------------------------- export

export const booksExportQuery = z.object({
  format: z.enum(['tally_xml', 'excel']),
  from: isoDate,
  to: isoDate,
  masters: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
});
export type BooksExportQuery = z.infer<typeof booksExportQuery>;
