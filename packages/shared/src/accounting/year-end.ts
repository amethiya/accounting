import { z } from 'zod';

import { companyEntityType } from '../company/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/** T-2001 / T-2002: year-end closing. Money is a decimal string; dates are YYYY-MM-DD. */

export const YEAR_END_CHECK_SEVERITIES = ['blocker', 'warning', 'info'] as const;
export type YearEndCheckSeverity = (typeof YEAR_END_CHECK_SEVERITIES)[number];

/** Every code a check provider may emit. The web needs an `enums:yearEndCheck.<code>` label for each one. */
export const YEAR_END_CHECK_CODES = [
  // accounting (T-2001 D6)
  'earlier_year_open',
  'year_not_ended',
  'entity_type_missing',
  'transfer_target_missing',
  'vouchers_draft',
  'suspense_balance',
  'opening_difference',
  'stock_cost_missing',
  'appropriation_used',
  'nil_result',
  'no_vouchers',
  'check_failed',
  // other modules (T-2003 D2, D3)
  'sales_unposted',
  'purchase_unposted',
  'expenses_unposted',
  'banking_unposted',
  'inventory_unposted',
  'bank_unreconciled',
  'statement_unposted',
  'gst_periods_open',
] as const;
export type YearEndCheckCode = (typeof YEAR_END_CHECK_CODES)[number];

export const YEAR_END_LINK_TARGETS = ['vouchers', 'ledger', 'trial_balance', 'stock_valuation', 'company_profile', 'year_end', 'module_list'] as const;

/** A typed hint; the web maps it to a route. */
export const yearEndLink = z.object({
  to: z.enum(YEAR_END_LINK_TARGETS),
  params: z.record(z.string()),
});
export type YearEndLink = z.infer<typeof yearEndLink>;

export const yearEndCheck = z.object({
  code: z.enum(YEAR_END_CHECK_CODES),
  severity: z.enum(YEAR_END_CHECK_SEVERITIES),
  /** The module that reported it. */
  module: z.string(),
  count: z.number().int().nonnegative(),
  amount: z.string().nullable(),
  detail: z.object({ inReview: z.number().int(), draft: z.number().int() }).optional(),
  link: yearEndLink.nullable(),
});
export type YearEndCheck = z.infer<typeof yearEndCheck>;

export const YEAR_END_TARGET_MODES = ['capital_single', 'capital_split', 'reserves'] as const;
export type YearEndTargetMode = (typeof YEAR_END_TARGET_MODES)[number];

/** One target of the profit transfer. `ledgerId` is null only while the reserves ledger does not exist yet (created at close). */
export const appropriationLine = z.object({
  ledgerId: z.string().uuid().nullable(),
  ledgerName: z.string(),
  /** Two decimals, e.g. `33.33`. */
  sharePercent: z.string(),
  /** Unsigned share of the profit or loss. Null for a caller who may not see profit figures. */
  amount: z.string().nullable(),
});
export type AppropriationLine = z.infer<typeof appropriationLine>;

export const YEAR_END_RESULT_KINDS = ['profit', 'loss', 'nil'] as const;

/** Money fields are null for a caller without the profit-figure keys. */
export const yearEndClosingView = z.object({
  id: z.string().uuid(),
  status: z.enum(['closed', 'reopened']),
  /** Signed: a profit is positive. */
  netProfit: z.string().nullable(),
  closingStock: z.string().nullable(),
  transferVoucherId: z.string().uuid().nullable(),
  transferVoucherNumber: z.string().nullable(),
  appropriation: z.array(appropriationLine),
  acknowledgedWarnings: z.array(z.object({ code: z.enum(YEAR_END_CHECK_CODES), count: z.number().int(), amount: z.string().nullable() })),
  lockBeforeClose: z.string().nullable(),
  lockAfterClose: z.string(),
  note: z.string().nullable(),
  closedAt: z.string(),
  closedByName: z.string(),
  reopenedAt: z.string().nullable(),
  reopenedByName: z.string().nullable(),
  reopenReason: z.string().nullable(),
});
export type YearEndClosingView = z.infer<typeof yearEndClosingView>;

const fyRef = z.object({ id: z.string().uuid(), label: z.string(), startDate: z.string(), endDate: z.string() });

export const yearEndOverview = z.object({
  financialYear: fyRef,
  entityType: companyEntityType.nullable(),
  /** Today in the books' time zone. */
  today: z.string(),
  status: z.enum(['open', 'closed']),
  /** Open and no blocker. */
  canClose: z.boolean(),
  /** Closed and no later year is closed. */
  canReopen: z.boolean(),
  /** An accounting firm manages these books and the caller is not admitted through it: closing and reopening are refused. */
  practiceControlled: z.boolean(),
  /** Empty for a closed year. Blockers first, then warnings, then information. */
  checks: z.array(yearEndCheck),
  /** Null for a caller without the profit-figure keys. */
  result: z
    .object({ netProfit: z.string(), kind: z.enum(YEAR_END_RESULT_KINDS), closingStock: z.string(), source: z.enum(['live', 'snapshot']) })
    .nullable(),
  target: z.object({
    mode: z.enum(YEAR_END_TARGET_MODES).nullable(),
    eligibleLedgers: z.array(z.object({ id: z.string().uuid(), name: z.string(), groupName: z.string() })),
    suggestion: z.array(appropriationLine),
  }),
  transferDate: z.string(),
  lock: z.object({ current: z.string().nullable(), afterClose: z.string() }),
  closing: yearEndClosingView.nullable(),
  /** Newest first, the live closing included. */
  history: z.array(yearEndClosingView),
});
export type YearEndOverview = z.infer<typeof yearEndOverview>;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, VALIDATION_CODES.DATE_INVALID);

export const YEAR_END_NOTE_MAX = 500;
export const YEAR_END_REASON_MIN = 10;
export const YEAR_END_REASON_MAX = 500;
export const YEAR_END_MAX_TARGETS = 50;

export const closeYearBody = z.object({
  /** Proprietorship: one line at 100.00. Partnership: shares that total 100.00. Ignored for LLPs and companies. */
  appropriation: z
    .array(z.object({ ledgerId: z.string().uuid(), sharePercent: z.string().regex(/^\d{1,3}(\.\d{1,2})?$/) }))
    .max(YEAR_END_MAX_TARGETS)
    .optional(),
  /** Every warning code of the checklist, ticked as reviewed. */
  acknowledgeWarnings: z.array(z.string().max(60)).max(100),
  /** The period lock the caller saw; a different one now is a 409. */
  expectedLockedThrough: isoDate.nullable(),
  note: z.string().trim().max(YEAR_END_NOTE_MAX).optional(),
});
export type CloseYearBody = z.infer<typeof closeYearBody>;

/** The length rule is checked by the service (422 YEAR_END_REASON_REQUIRED), so the schema only bounds the size. */
export const reopenYearBody = z.object({ reason: z.string().max(2000).default('') });
export type ReopenYearBody = z.infer<typeof reopenYearBody>;

/** T-2002 D9: last year's closing against next year's opening, ledger by ledger. Balances are signed, debit positive. */
export const carryForwardView = z.object({
  financialYear: fyRef,
  nextFinancialYear: z.object({ label: z.string(), startDate: z.string(), endDate: z.string() }),
  matches: z.boolean(),
  ledgersCompared: z.number().int(),
  differences: z.array(z.object({ ledgerId: z.string().uuid(), name: z.string(), closing: z.string(), nextOpening: z.string(), delta: z.string() })),
  stock: z.object({ closing: z.string(), nextOpening: z.string() }),
});
export type CarryForwardView = z.infer<typeof carryForwardView>;
