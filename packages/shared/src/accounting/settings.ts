import { z } from 'zod';

import { VALIDATION_CODES } from '../validation-codes.js';

/** T-0802 — books settings, the period lock and the financial-year list. */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, VALIDATION_CODES.DATE_INVALID);

export const financialYearView = z.object({
  id: z.string().uuid(),
  label: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  status: z.enum(['open', 'closed']),
  /** T-2001 D9: the live year-end closing, null while the year is open. */
  closing: z
    .object({ closedAt: z.string(), closedByName: z.string(), transferVoucherId: z.string().uuid().nullable(), transferVoucherNumber: z.string().nullable() })
    .nullable(),
});
export type FinancialYearView = z.infer<typeof financialYearView>;

export const accountingSettingsView = z.object({
  booksStartDate: z.string(),
  lockedThrough: z.string().nullable(),
  financialYearStartMonth: z.number().int().min(1).max(12),
  hasPostedVouchers: z.boolean(),
  currentFinancialYear: z.object({ label: z.string(), startDate: z.string(), endDate: z.string() }),
});
export type AccountingSettingsView = z.infer<typeof accountingSettingsView>;

export const setBooksStartBody = z.object({ booksStartDate: isoDate });
export type SetBooksStartBody = z.infer<typeof setBooksStartBody>;

export const setPeriodLockBody = z.object({
  lockedThrough: isoDate.nullable(),
  expectedLockedThrough: isoDate.nullable(),
});
export type SetPeriodLockBody = z.infer<typeof setPeriodLockBody>;
