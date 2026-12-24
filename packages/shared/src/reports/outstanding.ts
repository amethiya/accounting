import { z } from 'zod';

import { AGEING_BUCKETS, reportMeta } from './common.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-1710 - payment tracking: receivables and payables outstanding (party-wise and bill-wise), ageing buckets as
 * at any date, and due-date lists. Money is a NUMERIC decimal string (signed where a credit is possible).
 */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, VALIDATION_CODES.DATE_INVALID);
const uuid = z.string().uuid();
const money = z.string();
const boolString = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .default(false)
  .transform((v) => v === true || v === 'true');
const boolStringDefaultTrue = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .default(true)
  .transform((v) => v === true || v === 'true');

export const OUTSTANDING_MAX_PAGE_SIZE = 200;
/** D8: the longest due-date window. */
export const DUE_DATES_MAX_DAYS = 92;

export const outstandingView = z.enum(['party', 'bill']);
export type OutstandingView = z.infer<typeof outstandingView>;
export const outstandingBasis = z.enum(['due_date', 'doc_date']);
export type OutstandingBasis = z.infer<typeof outstandingBasis>;
export const outstandingSide = z.enum(['receivable', 'payable']);
export type OutstandingSide = z.infer<typeof outstandingSide>;

export const BILL_BUCKET_KEYS = ['not_due', ...AGEING_BUCKETS.map((b) => b.key)] as const;
export const billBucket = z.enum(BILL_BUCKET_KEYS);
export type BillBucket = z.infer<typeof billBucket>;

export const PARTY_OUTSTANDING_SORTS = ['name', 'net_outstanding', 'max_overdue'] as const;
export const BILL_OUTSTANDING_SORTS = ['due_date', 'date', 'balance', 'party'] as const;
export const OUTSTANDING_SORTS = [...PARTY_OUTSTANDING_SORTS, ...BILL_OUTSTANDING_SORTS] as const;

export const outstandingQuery = z.object({
  asOf: isoDate.optional(),
  view: outstandingView.default('party'),
  basis: outstandingBasis.default('due_date'),
  partyId: uuid.optional(),
  search: z.string().trim().min(1).max(100).optional(),
  overdueOnly: boolString,
  minAmount: z.string().regex(/^\d{1,16}(\.\d{1,2})?$/, VALIDATION_CODES.MONEY_FORMAT_INVALID).optional(),
  bucket: billBucket.optional(),
  sort: z.enum(OUTSTANDING_SORTS).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(OUTSTANDING_MAX_PAGE_SIZE).default(50),
});
export type OutstandingQuery = z.infer<typeof outstandingQuery>;

const bucketAmounts = z.object({ d0_30: money, d31_60: money, d61_90: money, d90_plus: money });
export type BucketAmounts = z.infer<typeof bucketAmounts>;

export const outstandingTargetType = z.enum(['sales_invoice', 'purchase_bill', 'expense']);

const page = z.object({
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});

export const outstandingPartyRow = z.object({
  partyId: uuid,
  name: z.string(),
  gstin: z.string().nullable(),
  partyType: z.enum(['customer', 'supplier', 'both']),
  creditDays: z.number().int().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  openTotal: money,
  notDue: money,
  buckets: bucketAmounts,
  onAccount: money,
  /** `receivables` on the payables row of a `both` party: its on-account amount is shown on the receivables side only (D5). */
  onAccountSide: z.literal('receivables').nullable(),
  netOutstanding: money,
  oldestDueDate: z.string().nullable(),
  maxOverdueDays: z.number().int(),
  openCount: z.number().int(),
  /** T-1712 D10: the latest reminder that was sent to this party, and its earliest open follow-up. */
  lastReminderAt: z.string().nullable().optional(),
  openFollowUp: z.object({ id: uuid, dueOn: z.string() }).nullable().optional(),
});
export type OutstandingPartyRow = z.infer<typeof outstandingPartyRow>;

export const outstandingPartyTotals = z.object({
  openTotal: money,
  notDue: money,
  buckets: bucketAmounts,
  onAccount: money,
  netOutstanding: money,
  openCount: z.number().int(),
  partyCount: z.number().int(),
});

export const outstandingPartyResponse = page.extend({
  view: z.literal('party'),
  side: outstandingSide,
  basis: outstandingBasis,
  data: z.array(outstandingPartyRow),
  totals: outstandingPartyTotals,
  meta: reportMeta,
});
export type OutstandingPartyResponse = z.infer<typeof outstandingPartyResponse>;

export const outstandingBillRow = z.object({
  targetType: outstandingTargetType,
  targetId: uuid,
  number: z.string().nullable(),
  date: z.string(),
  dueDate: z.string().nullable(),
  partyId: uuid,
  partyName: z.string(),
  partyAmount: money,
  adjustments: money,
  settled: money,
  refunded: money,
  balance: money,
  status: z.enum(['unpaid', 'partly_paid', 'paid', 'credit']),
  /** Days past the ageing reference date (negative = not yet due on the due-date basis). */
  days: z.number().int(),
  overdueDays: z.number().int(),
  bucket: billBucket,
});
export type OutstandingBillRow = z.infer<typeof outstandingBillRow>;

export const outstandingBillTotals = z.object({
  total: money,
  notDue: money,
  buckets: bucketAmounts,
  count: z.number().int(),
});

export const outstandingBillResponse = page.extend({
  view: z.literal('bill'),
  side: outstandingSide,
  basis: outstandingBasis,
  data: z.array(outstandingBillRow),
  totals: outstandingBillTotals,
  meta: reportMeta,
});
export type OutstandingBillResponse = z.infer<typeof outstandingBillResponse>;

export const outstandingResponse = z.union([outstandingPartyResponse, outstandingBillResponse]);
export type OutstandingResponse = z.infer<typeof outstandingResponse>;

// ---------------------------------------------------------------- due dates

export const dueDatesQuery = z.object({
  side: outstandingSide,
  from: isoDate,
  to: isoDate,
  includeOverdue: boolStringDefaultTrue,
  partyId: uuid.optional(),
});
export type DueDatesQuery = z.infer<typeof dueDatesQuery>;

export const dueDatesResponse = z.object({
  meta: reportMeta,
  side: outstandingSide,
  overdue: z.object({ count: z.number().int(), total: money, items: z.array(outstandingBillRow) }),
  days: z.array(z.object({ date: isoDate, items: z.array(outstandingBillRow), total: money })),
});
export type DueDatesResponse = z.infer<typeof dueDatesResponse>;
