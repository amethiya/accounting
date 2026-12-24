import { z } from 'zod';

import { GST_RETURN_NOTE_MAX } from './periods.js';
import { paginated } from '../../pagination.js';
import { isoDate } from '../../parser-contract.js';

/**
 * T-5803 - the yearly GST return (GSTR-9) across a firm's clients: who needs it, by when, and whether it is done. Tracking
 * only; the return is filed on the GST portal. A year is named by the calendar year it starts in (2025 = April 2025 to March 2026).
 */
export const GST_FIRST_FY = 2017;
export const GST_ANNUAL_NEEDS = ['auto', 'required', 'not_required'] as const;
export const GST_ANNUAL_STATUSES = ['not_started', 'in_progress', 'filed'] as const;
export const gstAnnualNeed = z.enum(GST_ANNUAL_NEEDS);
export const gstAnnualStatus = z.enum(GST_ANNUAL_STATUSES);
export type GstAnnualNeed = z.infer<typeof gstAnnualNeed>;
export type GstAnnualStatus = z.infer<typeof gstAnnualStatus>;

/** The record of one company and year. `version` 0 = nothing saved yet. */
export const gstAnnualReturnView = z.object({
  need: gstAnnualNeed,
  status: gstAnnualStatus,
  filedOn: z.string().nullable(),
  arn: z.string().nullable(),
  /** GSTR-9C, the reconciliation statement, was filed with it. */
  reconciliationFiled: z.boolean(),
  note: z.string().nullable(),
  version: z.number().int(),
});
export type GstAnnualReturnView = z.infer<typeof gstAnnualReturnView>;

export const gstAnnualReturnParams = z.object({ fy: z.coerce.number().int() });

/** `PUT /gst/annual-returns/:fy`: replaces the whole record. */
export const saveGstAnnualReturnBody = z
  .object({
    need: gstAnnualNeed,
    status: gstAnnualStatus,
    filedOn: isoDate.nullable(),
    arn: z.string().trim().max(20).nullable(),
    reconciliationFiled: z.boolean(),
    note: z.string().trim().max(GST_RETURN_NOTE_MAX).nullable(),
    expectedVersion: z.number().int().min(0),
  })
  .strict();
export type SaveGstAnnualReturnBody = z.infer<typeof saveGstAnnualReturnBody>;

/** Each matches one count of `summary`, so a tile lists exactly the clients it counts. */
export const PRACTICE_GST_ANNUAL_FILTERS = ['to_file', 'overdue', 'check', 'filed', 'not_needed'] as const;
export type PracticeGstAnnualFilter = (typeof PRACTICE_GST_ANNUAL_FILTERS)[number];

export const practiceGstAnnualQuery = z.object({
  fy: z.coerce.number().int(),
  status: z.enum(PRACTICE_GST_ANNUAL_FILTERS).optional(),
  search: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
export type PracticeGstAnnualQuery = z.infer<typeof practiceGstAnnualQuery>;

/** Why a client does or does not need the return. The sales figure itself stays with the client. */
export const GST_ANNUAL_REASONS = ['chosen', 'turnover_setting', 'sales_over', 'sales_under', 'no_sales', 'no_gstin'] as const;

export const practiceGstAnnualRow = z.object({
  company: z.object({ id: z.string().uuid(), name: z.string(), gstin: z.string().nullable() }),
  need: z.enum(['needed', 'not_needed', 'check']),
  reason: z.enum(GST_ANNUAL_REASONS),
  /** Sales are above the limit for GSTR-9C too. */
  reconciliation: z.boolean(),
  record: gstAnnualReturnView,
  overdue: z.boolean(),
  /** GSTR-1 and GSTR-3B of the year marked as filed here; all must be filed before GSTR-9. */
  returns: z.object({ filed: z.number().int(), total: z.number().int() }),
});
export type PracticeGstAnnualRow = z.infer<typeof practiceGstAnnualRow>;

export const practiceGstAnnualResponse = paginated(practiceGstAnnualRow).extend({
  fy: z.number().int(),
  /** From the platform's GST rules for that year; null when no rule is set. */
  due: z.string().nullable(),
  limits: z.object({ annual: z.string().nullable(), reconciliation: z.string().nullable() }),
  /** What this person may record. Marking as filed, and undoing it, takes more rights than the rest. */
  can: z.object({ edit: z.boolean(), file: z.boolean() }),
  summary: z.object({
    clients: z.number().int(),
    toFile: z.number().int(),
    overdue: z.number().int(),
    check: z.number().int(),
    filed: z.number().int(),
    notNeeded: z.number().int(),
  }),
});
export type PracticeGstAnnualResponse = z.infer<typeof practiceGstAnnualResponse>;
