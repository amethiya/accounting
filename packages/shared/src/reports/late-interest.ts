import { z } from 'zod';

import { reportMeta } from './common.js';
import { isoDay, percentString, recordVersion, optionalId } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-6703 - interest on bills paid late. The yearly rate and the free days are typed in by the company: one pair for all
 * customers, one for all suppliers, and a different pair for any single party. The report counts; it never posts.
 */
export const lateInterestSide = z.enum(['receivable', 'payable']);
export type LateInterestSide = z.infer<typeof lateInterestSide>;

export const lateInterestTermBody = z
  .object({
    side: lateInterestSide,
    /** Empty: the pair used for everyone without their own. */
    partyId: optionalId,
    /** Percent a year. */
    annualRate: percentString,
    /** Days after the due date before interest starts. */
    freeDays: z.number({ invalid_type_error: VALIDATION_CODES.REQUIRED }).int().min(0, VALIDATION_CODES.TOO_SMALL).max(365, VALIDATION_CODES.TOO_LARGE),
    /** 0 for a new one. */
    version: z.number().int().min(0),
  })
  .strict();
export type LateInterestTermBody = z.infer<typeof lateInterestTermBody>;

export const lateInterestTerm = z.object({
  id: z.string().uuid(),
  side: lateInterestSide,
  partyId: z.string().uuid().nullable(),
  partyName: z.string().nullable(),
  annualRate: z.string(),
  freeDays: z.number().int(),
  version: recordVersion,
});
export type LateInterestTerm = z.infer<typeof lateInterestTerm>;
export const lateInterestTermList = z.object({ items: z.array(lateInterestTerm) });
export type LateInterestTermList = z.infer<typeof lateInterestTermList>;

export const lateInterestQuery = z.object({
  side: lateInterestSide.default('receivable'),
  dateFrom: isoDay,
  dateTo: isoDay,
  partyId: z.string().uuid().optional(),
});
export type LateInterestQuery = z.infer<typeof lateInterestQuery>;

/** One stretch of days with the same unpaid amount. */
export const lateInterestPeriod = z.object({ from: z.string(), to: z.string(), days: z.number().int(), balance: z.string(), interest: z.string() });
export type LateInterestPeriod = z.infer<typeof lateInterestPeriod>;

export const lateInterestRow = z.object({
  targetType: z.enum(['sales_invoice', 'purchase_bill', 'expense']),
  targetId: z.string().uuid(),
  number: z.string().nullable(),
  date: z.string(),
  dueDate: z.string(),
  partyId: z.string().uuid(),
  partyName: z.string(),
  billAmount: z.string(),
  /** Still unpaid at the end of the period. */
  unpaid: z.string(),
  annualRate: z.string(),
  freeDays: z.number().int(),
  days: z.number().int(),
  interest: z.string(),
  periods: z.array(lateInterestPeriod),
});
export type LateInterestRow = z.infer<typeof lateInterestRow>;

export const lateInterestResponse = z.object({
  meta: reportMeta,
  side: lateInterestSide,
  dateFrom: z.string(),
  dateTo: z.string(),
  /** False until the company has typed in a rate for this side. */
  ratesSet: z.boolean(),
  rows: z.array(lateInterestRow),
  parties: z.array(z.object({ partyId: z.string().uuid(), partyName: z.string(), bills: z.number().int(), interest: z.string() })),
  totals: z.object({ bills: z.number().int(), interest: z.string() }),
});
export type LateInterestResponse = z.infer<typeof lateInterestResponse>;
