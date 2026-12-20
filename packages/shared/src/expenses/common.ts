import { z } from 'zod';

import { isoDateString } from '../inventory/kinds.js';
import { unsignedMoneyString } from '../masters/common.js';
import { gstinShape } from '../masters/parties.js';
import { reviewHeadView } from '../review/engine.js';
import { expectedVersion, salesTaxRegime } from '../sales/common.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * Expenses vocabulary and the pieces every M7 contract shares (T-1501). Money, rates and quantities
 * cross the wire as decimal strings, never JSON numbers (HANDOFF section 9.7). The server computes every
 * amount; a body carries inputs only.
 */

export const expenseStatus = z.enum(['draft', 'posted', 'discarded', 'voided']);
export type ExpenseStatus = z.infer<typeof expenseStatus>;

export const expensePaymentMode = z.enum(['paid', 'payable']);
export type ExpensePaymentMode = z.infer<typeof expensePaymentMode>;

export const expenseReceiptStatus = z.enum(['queued', 'processing', 'extracted', 'failed']);
export type ExpenseReceiptStatus = z.infer<typeof expenseReceiptStatus>;

export const expenseItcEligibility = z.enum(['eligible', 'ineligible', 'reversal']);

/** Number-series key (D9). */
export const EXPENSE_SERIES_KEY = 'expenses.expense';

/** Company feature behind recurring expenses (D12, Q-EXP-13 A). */
export const EXPENSE_RECURRING_FEATURE = 'recurring_expenses';

export const EXPENSE_MAX_LINES = 100;
export const EXPENSE_MAX_RECEIPTS = 5;
export const EXPENSE_VENDOR_BILL_NUMBER_MAX = 40;

/** Receipt file rules (T-1505 D1). */
export const EXPENSE_RECEIPT_MAX_BYTES = 10 * 1024 * 1024;
export const EXPENSE_RECEIPT_CONTENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;

// ----------------------------------------------------------------- warnings and issues

/** Warnings never block drafts; a duplicate vendor bill blocks at submit and post (D10). */
export const EXPENSE_WARNING_CODES = [
  'EXPENSE_VENDOR_BILL_DUPLICATE',
  'EXPENSE_BILL_NUMBER_MISSING',
  'EXPENSE_RECEIPT_MISSING',
  'EXPENSE_GSTIN_STATE_MISMATCH',
  'DATE_IN_FUTURE',
] as const;

/**
 * Params per warning: EXPENSE_VENDOR_BILL_DUPLICATE { expenseId, number }; EXPENSE_GSTIN_STATE_MISMATCH
 * { gstinState, stateCode }; EXPENSE_BILL_NUMBER_MISSING and EXPENSE_RECEIPT_MISSING none; DATE_IN_FUTURE
 * keeps the T-1201 params.
 */
export const expenseWarning = z.object({
  code: z.enum(EXPENSE_WARNING_CODES),
  params: z.record(z.union([z.string(), z.number()])),
});
export type ExpenseWarning = z.infer<typeof expenseWarning>;

/** Why a receipt failed extraction; stored in `expense_receipts.error_code`, labels written by T-1512. */
export const EXPENSE_RECEIPT_FAILURE_CODES = [
  'RECEIPT_UNREADABLE',
  'RECEIPT_UNSUPPORTED',
  'RECEIPT_NO_TEXT',
  'RECEIPT_OCR_UNAVAILABLE',
  'RECEIPT_TOO_MANY_PAGES',
  'RECEIPT_PASSWORD_PROTECTED',
  'RECEIPT_PARSER_UNAVAILABLE',
  'RECEIPT_CONTRACT_MISMATCH',
] as const;
export const expenseReceiptFailure = z.enum(EXPENSE_RECEIPT_FAILURE_CODES);
export type ExpenseReceiptFailure = z.infer<typeof expenseReceiptFailure>;

/** A blocking problem or a warning on an expense: a code (an error reason or a warning code) and its params. */
export const expenseIssue = z.object({
  code: z.string(),
  params: z.record(z.union([z.string(), z.number()])).optional(),
  lineNo: z.number().int().optional(),
});
export type ExpenseIssue = z.infer<typeof expenseIssue>;

export const expenseIssues = z.object({ blocking: z.array(expenseIssue), warnings: z.array(expenseIssue) });
export type ExpenseIssues = z.infer<typeof expenseIssues>;

// ----------------------------------------------------------------- shared input shapes

/** A positive amount, at most 2 decimals. */
export const expenseAmountString = unsignedMoneyString.refine((v) => /[1-9]/.test(v), VALIDATION_CODES.TOO_SMALL);

export const expenseVendorBillNumber = z
  .string()
  .trim()
  .min(1, VALIDATION_CODES.REQUIRED)
  .max(EXPENSE_VENDOR_BILL_NUMBER_MAX, VALIDATION_CODES.TOO_LONG);

export const expenseVendorGstin = gstinShape;
export const expenseStateCode = z.string().trim().regex(/^\d{2}$/, VALIDATION_CODES.STATE_CODE_INVALID);
export const expenseDate = isoDateString;

export { expectedVersion as expenseExpectedVersion };

export const expenseExpectedVersionBody = z.object({ expectedVersion }).strict();
export type ExpenseExpectedVersionBody = z.infer<typeof expenseExpectedVersionBody>;

export const expenseVoidBody = z
  .object({ expectedVersion, reason: z.string().trim().min(1, VALIDATION_CODES.REQUIRED).max(500, VALIDATION_CODES.TOO_LONG) })
  .strict();
export type ExpenseVoidBody = z.infer<typeof expenseVoidBody>;

/** Posting needs an explicit confirmation (HANDOFF section 9.4). */
/** `confirmed` is optional in the schema so a missing or false value reaches the controller, which answers REVIEW_NOT_CONFIRMED (T-4206 D4). */
export const expensePostBody = z.object({ expectedVersion, confirmed: z.boolean().optional() }).strict();
export type ExpensePostBody = z.infer<typeof expensePostBody>;

export const expenseIdParams = z.object({ id: z.string().uuid() });

// ----------------------------------------------------------------- shared view shapes

export const expenseAmount = z.string();
export const expenseNameRef = z.object({ id: z.string().uuid(), name: z.string() });
export const expenseReviewHead = reviewHeadView.nullable();
export const expenseTaxRegime = salesTaxRegime;

export const expenseLedgerTotal = z.object({ ledgerId: z.string().uuid(), amount: expenseAmount });
export type ExpenseLedgerTotal = z.infer<typeof expenseLedgerTotal>;
