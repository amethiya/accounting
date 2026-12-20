import { z } from 'zod';

import { isoDateString } from '../inventory/kinds.js';
import { listQuery, paginated } from '../pagination.js';
import {
  expenseNameRef,
  expenseReceiptFailure,
  expenseReceiptStatus,
  expenseStatus,
} from './common.js';

/**
 * Receipt capture contract (T-1505 endpoint table, written here once). `receiptExtractionView` is the
 * camelCase copy of the parser response (`vendor` becomes `vendorName`); it is stored in
 * `expense_receipts.extraction` after Zod validation. Money crosses as decimal strings, never numbers.
 * This file does not touch `parser-contract.ts` (T-1502 owns it).
 */

const nullableString = z.string().nullable();

export const receiptExtractionView = z.object({
  vendorName: nullableString,
  gstins: z.array(z.object({ value: z.string(), checksumValid: z.boolean() })),
  invoiceNumber: nullableString,
  date: nullableString,
  subtotal: nullableString,
  taxAmount: nullableString,
  cgst: nullableString,
  sgst: nullableString,
  igst: nullableString,
  cess: nullableString,
  taxRate: nullableString,
  total: nullableString,
  confidence: z.number().min(0).max(1),
  fieldConfidence: z.object({
    vendor: z.number().min(0).max(1).nullable(),
    date: z.number().min(0).max(1).nullable(),
    total: z.number().min(0).max(1).nullable(),
    taxAmount: z.number().min(0).max(1).nullable(),
    invoiceNumber: z.number().min(0).max(1).nullable(),
    subtotal: z.number().min(0).max(1).nullable(),
  }),
  warnings: z.array(z.string()),
  ocrUsed: z.boolean(),
  pageCount: z.number().int(),
});
export type ReceiptExtractionView = z.infer<typeof receiptExtractionView>;

/** What the form can prefill from a receipt (T-1505 D6). Suggestions never create a draft (Q-EXP-19 A). */
export const expenseSuggestion = z.object({
  body: z.object({
    date: isoDateString.optional(),
    partyId: z.string().uuid().optional(),
    vendorName: z.string().optional(),
    vendorGstin: z.string().optional(),
    vendorBillNumber: z.string().optional(),
    vendorBillDate: isoDateString.optional(),
    pricesIncludeTax: z.literal(true),
    lines: z.array(
      z.object({
        categoryId: z.string().uuid().nullable(),
        amount: nullableString,
        taxRateId: z.string().uuid().nullable(),
      }),
    ),
  }),
  matches: z.object({
    party: z.object({ id: z.string().uuid(), name: z.string(), by: z.enum(['gstin', 'name']), score: z.number() }).nullable(),
    category: z.object({ id: z.string().uuid(), name: z.string(), by: z.literal('history') }).nullable(),
    taxRate: z.object({ id: z.string().uuid(), name: z.string(), rate: z.string(), by: z.enum(['exact', 'implied']) }).nullable(),
  }),
  lowConfidenceFields: z.array(z.string()),
});
export type ExpenseSuggestion = z.infer<typeof expenseSuggestion>;

export const expenseReceiptView = z.object({
  id: z.string().uuid(),
  fileName: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int(),
  status: expenseReceiptStatus,
  errorCode: expenseReceiptFailure.nullable(),
  attempts: z.number().int(),
  expense: z.object({ id: z.string().uuid(), number: nullableString, status: expenseStatus }).nullable(),
  uploadedBy: expenseNameRef,
  createdAt: z.string(),
  processedAt: nullableString,
  extraction: receiptExtractionView.nullable(),
  /** Present on detail reads of an extracted receipt; list items omit it. */
  suggestion: expenseSuggestion.nullable().optional(),
});
export type ExpenseReceiptView = z.infer<typeof expenseReceiptView>;

export const expenseReceiptResponse = z.object({ receipt: expenseReceiptView });
export type ExpenseReceiptResponse = z.infer<typeof expenseReceiptResponse>;

export const expenseReceiptIdParams = z.object({ id: z.string().uuid() });

export const expenseReceiptUploadFields = z.object({ expenseId: z.string().uuid().optional() });

const booleanQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

export const expenseReceiptListQuery = listQuery.omit({ sort: true }).extend({
  status: expenseReceiptStatus.optional(),
  linked: booleanQuery.optional(),
  /** `me`, or the uuid of an uploader (Q-EXP-12 A: the inbox is company-wide). */
  uploadedBy: z.union([z.literal('me'), z.string().uuid()]).optional(),
  from: isoDateString.optional(),
  to: isoDateString.optional(),
  sort: z.enum(['createdAt']).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
});
export type ExpenseReceiptListQuery = z.infer<typeof expenseReceiptListQuery>;

export const expenseReceiptUploader = z.object({ id: z.string().uuid(), name: z.string(), count: z.number().int() });
export type ExpenseReceiptUploader = z.infer<typeof expenseReceiptUploader>;

/** `uploaders`: who uploaded receipts under the current filters (excluding `uploadedBy`), max 50, most first. */
export const expenseReceiptListResponse = paginated(expenseReceiptView).extend({ uploaders: z.array(expenseReceiptUploader) });
export type ExpenseReceiptListResponse = z.infer<typeof expenseReceiptListResponse>;

export const expenseReceiptContentQuery = z.object({ download: z.enum(['0', '1']).default('0') });

export const expenseReceiptRetryBody = z.object({}).strict();
export const expenseReceiptUnlinkBody = z.object({}).strict();
