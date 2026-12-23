import { z } from 'zod';

import { isoDateString } from '../inventory/kinds.js';
import { listQuery, paginated } from '../pagination.js';
import { purchaseBreakupRow, purchaseTotalsView } from '../purchase/common.js';
import { reviewState } from '../review/engine.js';
import { VALIDATION_CODES } from '../validation-codes.js';
import {
  EXPENSE_MAX_LINES,
  EXPENSE_MAX_RECEIPTS,
  expenseAmount,
  expenseAmountString,
  expenseExpectedVersion,
  expenseIssue,
  expenseIssues,
  expenseItcEligibility,
  expenseLedgerTotal,
  expenseNameRef,
  expensePaymentMode,
  expenseReceiptStatus,
  expenseReviewHead,
  expenseStateCode,
  expenseStatus,
  expenseTaxRegime,
  expenseVendorBillNumber,
  expenseVendorGstin,
} from './common.js';

/**
 * Expense bodies and views (T-1503 endpoint table, written here once so the web contract is fixed).
 * Every body carries inputs only; the server resolves, snapshots and computes every amount.
 */

// ----------------------------------------------------------------- bodies

export const expenseLineInput = z
  .object({
    categoryId: z.string().uuid(),
    description: z.string().trim().max(500, VALIDATION_CODES.TOO_LONG).nullish(),
    /** Service accounting code, 4 to 8 digits. */
    sacCode: z.string().trim().regex(/^[0-9]{4,8}$/, VALIDATION_CODES.FORMAT_INVALID).nullish(),
    amount: expenseAmountString,
    /** No tax rate means "No GST" (D4): computed at 0 %, not reverse charge. */
    taxRateId: z.string().uuid().nullish(),
    /** Reverse charge (Q-GST-07 A). Defaults to false; needs a tax rate. */
    reverseCharge: z.boolean().optional(),
    /** Input tax credit treatment (Q-GST-05 A). Defaults to `eligible`. */
    itcEligibility: expenseItcEligibility.optional(),
  })
  .strict();
export type ExpenseLineInput = z.infer<typeof expenseLineInput>;

const expenseBodyShape = {
  date: isoDateString,
  paymentMode: expensePaymentMode,
  /** `paid` only; defaults to the company's Cash ledger (T-1503 D3). A cash or bank ledger. */
  paidFromLedgerId: z.string().uuid().nullish(),
  /** A Masters supplier or both-type party; required for `payable`. Excludes the typed vendor fields. */
  partyId: z.string().uuid().nullish(),
  vendorName: z.string().trim().min(1, VALIDATION_CODES.REQUIRED).max(200, VALIDATION_CODES.TOO_LONG).nullish(),
  vendorGstin: expenseVendorGstin.nullish(),
  vendorStateCode: expenseStateCode.nullish(),
  vendorBillNumber: expenseVendorBillNumber.nullish(),
  /** Defaults to `date` when a bill number is given; not after `date`. */
  vendorBillDate: isoDateString.nullish(),
  /** `payable` only. */
  dueDate: isoDateString.nullish(),
  /** Defaults to the company's state (Q-PUR-19 A). 99 is not valid. */
  placeOfSupply: expenseStateCode.optional(),
  /** Defaults to true for expenses (Q-EXP-03 A). */
  pricesIncludeTax: z.boolean().optional(),
  /** Defaults to false for expenses (Q-EXP-04 A). */
  roundOffEnabled: z.boolean().optional(),
  /** Payment reference: UPI, cheque or card slip. */
  reference: z.string().trim().max(60, VALIDATION_CODES.TOO_LONG).nullish(),
  notes: z.string().trim().max(2000, VALIDATION_CODES.TOO_LONG).nullish(),
  /** M21: the branch or department this spending belongs to. */
  costCentreId: z.string().uuid().nullish(),
  lines: z.array(expenseLineInput).min(1, VALIDATION_CODES.TOO_FEW).max(EXPENSE_MAX_LINES, VALIDATION_CODES.TOO_MANY),
  /** "Link these receipts too"; never unlinks (T-1503 D8). */
  receiptIds: z.array(z.string().uuid()).max(EXPENSE_MAX_RECEIPTS, VALIDATION_CODES.TOO_MANY).optional(),
};

interface BodyRuleFields {
  paymentMode: 'paid' | 'payable';
  paidFromLedgerId?: string | null | undefined;
  partyId?: string | null | undefined;
  vendorName?: string | null | undefined;
  vendorGstin?: string | null | undefined;
  vendorStateCode?: string | null | undefined;
  dueDate?: string | null | undefined;
}

/** Cross-field rules shared by the body and the recurring template. */
function applyBodyRules(v: BodyRuleFields, ctx: z.RefinementCtx): void {
  if (v.partyId) {
    for (const field of ['vendorName', 'vendorGstin', 'vendorStateCode'] as const) {
      if (v[field]) ctx.addIssue({ code: z.ZodIssueCode.custom, message: VALIDATION_CODES.NOT_ALLOWED, path: [field] });
    }
  }
  if (v.paidFromLedgerId && v.paymentMode !== 'paid') {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: VALIDATION_CODES.NOT_ALLOWED, path: ['paidFromLedgerId'] });
  }
  if (v.dueDate && v.paymentMode !== 'payable') {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: VALIDATION_CODES.NOT_ALLOWED, path: ['dueDate'] });
  }
}

export const expenseBodyObject = z.object(expenseBodyShape).strict();
export const expenseBody = expenseBodyObject.superRefine(applyBodyRules);
export type ExpenseBody = z.infer<typeof expenseBody>;

/** `post: true` posts at once: needs `expenses.approve` and `confirmed: true` (HANDOFF section 9.4). */
export const createExpenseBody = expenseBodyObject
  .extend({ post: z.boolean().default(false), confirmed: z.boolean().optional() })
  .superRefine(applyBodyRules);
export type CreateExpenseBody = z.infer<typeof createExpenseBody>;

export const updateExpenseBody = expenseBodyObject.extend({ expectedVersion: expenseExpectedVersion }).superRefine(applyBodyRules);
export type UpdateExpenseBody = z.infer<typeof updateExpenseBody>;

/**
 * What a recurring profile generates (T-1506 D1): the body without the per-run fields, plus `dueInDays`
 * for a payable expense (replaces a fixed due date).
 */
export const expenseTemplate = expenseBodyObject
  .omit({ date: true, vendorBillNumber: true, vendorBillDate: true, dueDate: true, receiptIds: true })
  .extend({ dueInDays: z.number().int().min(0).max(365).nullish() })
  .superRefine(applyBodyRules);
export type ExpenseTemplate = z.infer<typeof expenseTemplate>;

// ----------------------------------------------------------------- list query

const booleanQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

/** `sort` is a field name here, not `field:dir`. */
export const expenseListQuery = listQuery.omit({ sort: true }).extend({
  status: expenseStatus.optional(),
  reviewState: reviewState.optional(),
  paymentMode: expensePaymentMode.optional(),
  partyId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  paidFromLedgerId: z.string().uuid().optional(),
  from: isoDateString.optional(),
  to: isoDateString.optional(),
  hasReceipt: booleanQuery.optional(),
  sort: z.enum(['date', 'number', 'grandTotal']).default('date'),
  order: z.enum(['asc', 'desc']).default('desc'),
});
export type ExpenseListQuery = z.infer<typeof expenseListQuery>;

// ----------------------------------------------------------------- views

export const expenseSummary = z.object({
  id: z.string().uuid(),
  number: z.string().nullable(),
  date: z.string(),
  status: expenseStatus,
  paymentMode: expensePaymentMode,
  paidFrom: expenseNameRef.nullable(),
  party: expenseNameRef.nullable(),
  /** The vendor snapshot name (party or typed). */
  vendorName: z.string().nullable(),
  vendorBillNumber: z.string().nullable(),
  /** Distinct category names, at most 3, then "+n". */
  categories: z.array(z.string()),
  grandTotal: expenseAmount,
  itcTotal: expenseAmount,
  dueDate: z.string().nullable(),
  receiptCount: z.number().int(),
  createdBy: expenseNameRef,
  createdAt: z.string(),
  postedAt: z.string().nullable(),
  review: expenseReviewHead,
});
export type ExpenseSummary = z.infer<typeof expenseSummary>;

export const expenseLineView = z.object({
  id: z.string().uuid(),
  lineNo: z.number().int(),
  category: expenseNameRef,
  ledger: expenseNameRef,
  description: z.string().nullable(),
  sacCode: z.string().nullable(),
  amount: expenseAmount,
  /** `rate`/`cessRate` are the chosen master rate; `appliedRate`/`appliedCessRate` are what was charged (0 for an unregistered vendor). Null = "No GST". */
  taxRate: z
    .object({
      id: z.string().uuid(),
      name: z.string(),
      rate: z.string(),
      cessRate: z.string(),
      appliedRate: z.string(),
      appliedCessRate: z.string(),
    })
    .nullable(),
  taxableAmount: expenseAmount,
  cgstRate: z.string(),
  cgstAmount: expenseAmount,
  sgstRate: z.string(),
  sgstAmount: expenseAmount,
  igstRate: z.string(),
  igstAmount: expenseAmount,
  cessAmount: expenseAmount,
  reverseCharge: z.boolean(),
  itcEligibility: expenseItcEligibility,
  itcAmount: expenseAmount,
  costTaxAmount: expenseAmount,
  lineTotal: expenseAmount,
});
export type ExpenseLineView = z.infer<typeof expenseLineView>;

export const expenseReceiptRef = z.object({
  id: z.string().uuid(),
  fileName: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int(),
  status: expenseReceiptStatus,
  uploadedBy: expenseNameRef,
  createdAt: z.string(),
});
export type ExpenseReceiptRef = z.infer<typeof expenseReceiptRef>;

export const expenseDetail = expenseSummary.extend({
  version: z.number().int(),
  vendor: z.object({
    name: z.string().nullable(),
    gstin: z.string().nullable(),
    stateCode: z.string(),
    registered: z.boolean(),
    source: z.enum(['party', 'typed', 'none']),
  }),
  recipient: z.object({ gstin: z.string().nullable(), stateCode: z.string().nullable() }),
  vendorBillDate: z.string().nullable(),
  placeOfSupply: z.string(),
  taxRegime: expenseTaxRegime,
  /** Label only: 'UTGST' when the vendor's state is a UT without a legislature; stored and posted as SGST. */
  stateHalfLabel: z.enum(['SGST', 'UTGST']),
  pricesIncludeTax: z.boolean(),
  roundOffEnabled: z.boolean(),
  reference: z.string().nullable(),
  notes: z.string().nullable(),
  costCentre: expenseNameRef.nullable(),
  lines: z.array(expenseLineView),
  totals: purchaseTotalsView,
  breakup: z.array(purchaseBreakupRow),
  ledgerTotals: z.array(expenseLedgerTotal),
  issues: expenseIssues,
  receipts: z.array(expenseReceiptRef),
  voucher: z.object({ id: z.string().uuid(), number: z.string(), type: z.string() }).nullable(),
  /** Only for a caller holding `expenses.approve`; the VoucherPreview shape from the review engine. */
  voucherPreview: z.unknown().nullable(),
  recurringProfile: expenseNameRef.nullable(),
  voidReason: z.string().nullable(),
});
export type ExpenseDetail = z.infer<typeof expenseDetail>;

export const expenseWriteResponse = z.object({ expense: expenseDetail, warnings: z.array(expenseIssue) });
export type ExpenseWriteResponse = z.infer<typeof expenseWriteResponse>;

export const expenseListResponse = paginated(expenseSummary);

/** A category as the form sees it (T-1503 D12): unusable ones are shown disabled with a hint. */
export const expenseCategoryOption = z.object({
  id: z.string().uuid(),
  name: z.string(),
  ledger: expenseNameRef.nullable(),
  usable: z.boolean(),
  reason: z.enum(['NO_LEDGER', 'LEDGER_NOT_EXPENSE', 'LEDGER_INACTIVE']).nullable(),
});
export type ExpenseCategoryOption = z.infer<typeof expenseCategoryOption>;

export const expensePaidFromLedger = expenseNameRef.extend({ kind: z.enum(['cash', 'bank']) });

/** GET /expenses/defaults (T-1503 #1). */
export const expenseDefaultsView = z.object({
  recipient: z.object({ gstin: z.string().nullable(), stateCode: z.string().nullable(), stateHalfLabel: z.enum(['SGST', 'UTGST']) }),
  pricesIncludeTax: z.boolean(),
  roundOff: z.object({ enabled: z.boolean(), ledgerPresent: z.boolean() }),
  defaultPaymentTermsDays: z.number().int(),
  paidFromLedgers: z.array(expensePaidFromLedger),
  defaultPaidFromLedger: expenseNameRef.nullable(),
  categories: z.array(expenseCategoryOption),
  features: z.object({ recurringExpenses: z.boolean() }),
});
export type ExpenseDefaultsView = z.infer<typeof expenseDefaultsView>;
