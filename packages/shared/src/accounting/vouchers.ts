import { z } from 'zod';

import { unsignedMoneyString } from '../masters/common.js';
import { listQuery } from '../pagination.js';
import { reviewHeadView } from '../review/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-0801 WP-0 — the accounting voucher contract. Money is a decimal STRING on
 * the wire (HANDOFF §9.7); the engine does the arithmetic with decimal.js.
 * The T-0802 report shapes join this folder in that ticket.
 */

export const VOUCHER_TYPES = ['journal', 'payment', 'receipt', 'contra', 'sales', 'purchase', 'debit_note', 'credit_note'] as const;
export const voucherType = z.enum(VOUCHER_TYPES);
export type VoucherType = z.infer<typeof voucherType>;

/** The types a person may enter by hand. The rest come only from a source module (D10). */
export const MANUAL_VOUCHER_TYPES = ['journal', 'payment', 'receipt', 'contra'] as const;

export const voucherStatus = z.enum(['draft', 'posted', 'voided', 'discarded']);
export type VoucherStatus = z.infer<typeof voucherStatus>;

export const VOUCHER_MIN_LINES = 2;
export const VOUCHER_MAX_LINES = 500;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, VALIDATION_CODES.DATE_INVALID);

/** True when a canonical unsigned decimal string is greater than zero (string test, no number conversion). */
export function isPositiveDecimalString(value: string): boolean {
  return /[1-9]/.test(value);
}

export const voucherLineInput = z
  .object({
    ledgerId: z.string().uuid(),
    debit: unsignedMoneyString.default('0'),
    credit: unsignedMoneyString.default('0'),
    narration: z.string().max(500).nullish(),
    projectId: z.string().uuid().nullish(),
    costCentreId: z.string().uuid().nullish(),
  })
  .superRefine((line, ctx) => {
    // Each line has exactly one positive side (D4, Q-ACC-01 A).
    const hasDebit = isPositiveDecimalString(line.debit);
    const hasCredit = isPositiveDecimalString(line.credit);
    if (hasDebit === hasCredit) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['debit'], message: VALIDATION_CODES.LINE_ONE_SIDE });
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['credit'], message: VALIDATION_CODES.LINE_ONE_SIDE });
    }
  });
export type VoucherLineInput = z.infer<typeof voucherLineInput>;

export const voucherInputBody = z.object({
  type: voucherType,
  date: isoDate,
  narration: z.string().max(1000).nullish(),
  reference: z.string().max(100).nullish(),
  referenceDate: isoDate.nullish(),
  lines: z.array(voucherLineInput).min(VOUCHER_MIN_LINES).max(VOUCHER_MAX_LINES),
});
export type VoucherInputBody = z.infer<typeof voucherInputBody>;

export const voucherLine = z.object({
  id: z.string().uuid(),
  lineNo: z.number().int(),
  ledgerId: z.string().uuid(),
  debit: z.string(),
  credit: z.string(),
  narration: z.string().nullable(),
  projectId: z.string().uuid().nullable(),
  costCentreId: z.string().uuid().nullable(),
});
export type VoucherLine = z.infer<typeof voucherLine>;

export const voucherSummary = z.object({
  id: z.string().uuid(),
  type: voucherType,
  status: voucherStatus,
  date: z.string(),
  number: z.string().nullable(),
  narration: z.string().nullable(),
  reference: z.string().nullable(),
  total: z.string(),
  version: z.number().int(),
  sourceModule: z.string(),
  sourceType: z.string().nullable(),
  financialYearId: z.string().uuid(),
  createdAt: z.string(),
  postedAt: z.string().nullable(),
});
export type VoucherSummary = z.infer<typeof voucherSummary>;

export const voucherDetail = voucherSummary.extend({
  referenceDate: z.string().nullable(),
  sourceId: z.string().uuid().nullable(),
  sourceGroupId: z.string().uuid().nullable(),
  reversesVoucherId: z.string().uuid().nullable(),
  createdBy: z.string().uuid(),
  postedBy: z.string().uuid().nullable(),
  approvedBy: z.string().uuid().nullable(),
  voidedBy: z.string().uuid().nullable(),
  voidedAt: z.string().nullable(),
  voidReason: z.string().nullable(),
  lines: z.array(voucherLine),
});
export type VoucherDetail = z.infer<typeof voucherDetail>;

export const voucherVersionEvent = z.enum(['posted', 'edited', 'voided', 'reversed']);
export type VoucherVersionEvent = z.infer<typeof voucherVersionEvent>;

/**
 * What the edit log keeps for each event: the full header and lines AFTER the
 * event, minus volatile bookkeeping (ids, timestamps, version), so two
 * snapshots differ exactly in the fields that changed.
 */
export const voucherSnapshot = z.object({
  type: voucherType,
  status: voucherStatus,
  date: z.string(),
  number: z.string().nullable(),
  narration: z.string().nullable(),
  reference: z.string().nullable(),
  referenceDate: z.string().nullable(),
  sourceModule: z.string(),
  sourceType: z.string().nullable(),
  sourceId: z.string().nullable(),
  sourceGroupId: z.string().nullable(),
  reversesVoucherId: z.string().nullable(),
  financialYearId: z.string().uuid(),
  lines: z.array(
    z.object({
      lineNo: z.number().int(),
      ledgerId: z.string().uuid(),
      debit: z.string(),
      credit: z.string(),
      narration: z.string().nullable(),
      projectId: z.string().nullable(),
      costCentreId: z.string().nullable(),
    }),
  ),
});
export type VoucherSnapshot = z.infer<typeof voucherSnapshot>;

export const voucherVersion = z.object({
  id: z.string().uuid(),
  voucherId: z.string().uuid(),
  version: z.number().int(),
  event: voucherVersionEvent,
  snapshot: voucherSnapshot,
  reason: z.string().nullable(),
  actorId: z.string().uuid(),
  createdAt: z.string(),
});
export type VoucherVersion = z.infer<typeof voucherVersion>;

export const listVouchersQuery = listQuery.extend({
  status: voucherStatus.optional(),
  type: voucherType.optional(),
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
});
export type ListVouchersQuery = z.infer<typeof listVouchersQuery>;

export interface VoucherWarning {
  code: string;
  params?: Record<string, string | number>;
}

// ------------------------------------------------------------ T-0802 API views
//
// What the HTTP API returns. They are built from the engine rows above plus
// ledger and user names, so a screen needs no second lookup. Money stays a
// decimal string.

export const userRef = z.object({ userId: z.string().uuid(), fullName: z.string() });
export type UserRef = z.infer<typeof userRef>;

export const voucherLineView = z.object({
  lineNo: z.number().int(),
  ledger: z.object({ id: z.string().uuid(), name: z.string(), groupName: z.string() }),
  debit: z.string(),
  credit: z.string(),
  narration: z.string().nullable(),
  projectId: z.string().uuid().nullable(),
  costCentreId: z.string().uuid().nullable(),
});
export type VoucherLineView = z.infer<typeof voucherLineView>;

export const voucherSummaryView = z.object({
  id: z.string().uuid(),
  type: voucherType,
  status: voucherStatus,
  number: z.string().nullable(),
  date: z.string(),
  narration: z.string().nullable(),
  reference: z.string().nullable(),
  /** Sum of the debits of the current lines. */
  amount: z.string(),
  source: z
    .object({ module: z.string(), type: z.string(), id: z.string().uuid().nullable(), groupId: z.string().uuid().nullable() })
    .nullable(),
  /** Set on a reversal journal: the voucher it reverses. */
  reversesVoucherId: z.string().uuid().nullable(),
  /** Set on a reversed voucher: the live reversal journal. */
  reversedByVoucherId: z.string().uuid().nullable(),
  createdBy: userRef,
  postedAt: z.string().nullable(),
  version: z.number().int(),
  /** T-1002: the voucher's review item, when it was ever submitted. Absent where the list does not look it up. */
  review: reviewHeadView.nullable().optional(),
});
export type VoucherSummaryView = z.infer<typeof voucherSummaryView>;

export const voucherDetailView = voucherSummaryView.extend({
  referenceDate: z.string().nullable(),
  lines: z.array(voucherLineView),
  approvedBy: userRef.nullable(),
  voidedBy: userRef.nullable(),
  voidedAt: z.string().nullable(),
  voidReason: z.string().nullable(),
  /** Not source-owned, not reversed, draft or posted, and the date is not locked. */
  editable: z.boolean(),
  ownerModule: z.string().nullable(),
  /** T-6506: closed by the auditor's password. */
  audited: z.boolean(),
});
export type VoucherDetailView = z.infer<typeof voucherDetailView>;

export const voucherWarningView = z.object({
  code: z.string(),
  params: z.record(z.union([z.string(), z.number()])).optional(),
});

/** The response of every write: the voucher plus non-blocking warnings. */
export const voucherWriteView = voucherDetailView.extend({ warnings: z.array(voucherWarningView) });
export type VoucherWriteView = z.infer<typeof voucherWriteView>;

export const voucherVersionView = z.object({
  version: z.number().int(),
  event: voucherVersionEvent,
  at: z.string(),
  actor: userRef,
  reason: z.string().nullable(),
  /** The reversal link: on a reversal journal's own history, the voucher it reverses. */
  reversesVoucherId: z.string().uuid().nullable(),
  /** On a reversed voucher's history, the live reversal journal. */
  reversedByVoucherId: z.string().uuid().nullable(),
  snapshot: z.object({
    date: z.string(),
    narration: z.string().nullable(),
    reference: z.string().nullable(),
    referenceDate: z.string().nullable(),
    lines: z.array(
      z.object({
        ledgerId: z.string().uuid(),
        ledgerName: z.string(),
        debit: z.string(),
        credit: z.string(),
        narration: z.string().nullable(),
      }),
    ),
  }),
});
export type VoucherVersionView = z.infer<typeof voucherVersionView>;

export const IDEMPOTENCY_KEY_MIN = 8;
export const IDEMPOTENCY_KEY_MAX = 100;
export const idempotencyKeyHeader = z.string().min(IDEMPOTENCY_KEY_MIN).max(IDEMPOTENCY_KEY_MAX);

export const MANUAL_VOUCHER_TYPE_ENUM = z.enum(MANUAL_VOUCHER_TYPES);

export const createVoucherBody = voucherInputBody.extend({
  type: MANUAL_VOUCHER_TYPE_ENUM,
  post: z.boolean(),
});
export type CreateVoucherBody = z.infer<typeof createVoucherBody>;

export const updateVoucherBody = voucherInputBody.omit({ type: true }).extend({
  expectedVersion: z.number().int().min(1),
  reason: z.string().trim().min(1).max(500).optional(),
});
export type UpdateVoucherBody = z.infer<typeof updateVoucherBody>;

export const expectedVersionBody = z.object({ expectedVersion: z.number().int().min(1) });
export type ExpectedVersionBody = z.infer<typeof expectedVersionBody>;

export const voidVoucherBody = expectedVersionBody.extend({ reason: z.string().trim().min(1).max(500) });
export type VoidVoucherBody = z.infer<typeof voidVoucherBody>;

export const reverseVoucherBody = expectedVersionBody.extend({
  date: isoDate,
  narration: z.string().max(1000).nullish(),
});
export type ReverseVoucherBody = z.infer<typeof reverseVoucherBody>;

export const VOUCHER_LIST_STATUSES = ['posted', 'draft', 'voided', 'discarded', 'all'] as const;
export const VOUCHER_LIST_SORTS = ['date', 'number', 'createdAt'] as const;

export const voucherListQuery = listQuery.extend({
  type: voucherType.optional(),
  status: z.enum(VOUCHER_LIST_STATUSES).default('posted'),
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
  ledgerId: z.string().uuid().optional(),
});
export type VoucherListQuery = z.infer<typeof voucherListQuery>;
