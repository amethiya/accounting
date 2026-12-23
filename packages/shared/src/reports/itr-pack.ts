import { z } from 'zod';

/**
 * T-2005: the income-tax working papers, one Excel workbook per financial year. The product never files a return and maps
 * nothing to ITR form codes.
 */
export const ITR_PACK_SECTIONS = [
  'cover',
  'profit_and_loss',
  'balance_sheet',
  'trial_balance',
  'schedules',
  'capital_accounts',
  'debtors',
  'creditors',
  'expense_summary',
  'interest_charges',
  'statement_summary',
  'ledger_entries',
  'year_end_record',
] as const;
export type ItrPackSection = (typeof ITR_PACK_SECTIONS)[number];

export function isItrPackSection(value: string): value is ItrPackSection {
  return (ITR_PACK_SECTIONS as readonly string[]).includes(value);
}

/** `too_large` still exports, with totals in place of the entries. */
export const ITR_PACK_REASONS = ['no_access', 'no_data', 'too_large'] as const;
export type ItrPackReason = (typeof ITR_PACK_REASONS)[number];

export const ITR_PACK_INTEREST_LEDGERS_MAX = 200;

export const itrPackInfoQuery = z.object({ financialYearId: z.string().uuid() });
export type ItrPackInfoQuery = z.infer<typeof itrPackInfoQuery>;

export const itrPackExportView = z.object({
  id: z.string().uuid(),
  provisional: z.boolean(),
  sections: z.array(z.string()),
  sha256: z.string(),
  bytes: z.number().int(),
  exportedAt: z.string(),
  exportedByName: z.string(),
});
export type ItrPackExportView = z.infer<typeof itrPackExportView>;

export const itrPackInfo = z.object({
  financialYear: z.object({ id: z.string().uuid(), label: z.string(), startDate: z.string(), endDate: z.string() }),
  /** e.g. `2026-27` for FY 2025-26. */
  assessmentYear: z.string(),
  /** The year is not closed: every sheet and the file name say PROVISIONAL. */
  provisional: z.boolean(),
  company: z.object({ name: z.string(), pan: z.string().nullable(), gstin: z.string().nullable() }),
  sections: z.array(
    z.object({
      key: z.enum(ITR_PACK_SECTIONS),
      available: z.boolean(),
      reason: z.enum(ITR_PACK_REASONS).nullable(),
      rows: z.number().int(),
    }),
  ),
  /** Every income and expense ledger; `selected` marks the ones picked by name for the interest sheet. */
  interestLedgers: z.array(z.object({ id: z.string().uuid(), name: z.string(), groupName: z.string(), selected: z.boolean() })),
  /** The last five, newest first. */
  exports: z.array(itrPackExportView),
});
export type ItrPackInfo = z.infer<typeof itrPackInfo>;

export const itrPackExportBody = z.object({
  financialYearId: z.string().uuid(),
  /** Must be true; anything else is refused before any data is read. */
  confirmed: z.boolean().optional(),
  /** Default: every available section. The cover is always included. Unknown keys are a 422 from the service. */
  sections: z.array(z.string().max(60)).max(30).optional(),
  interestLedgerIds: z.array(z.string().uuid()).max(ITR_PACK_INTEREST_LEDGERS_MAX).optional(),
});
export type ItrPackExportBody = z.infer<typeof itrPackExportBody>;
