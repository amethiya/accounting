import { z } from 'zod';

import { isoDateString } from '../inventory/kinds.js';
import { listQuery } from '../pagination.js';
import { VALIDATION_CODES } from '../validation-codes.js';
import { expectedVersion, salesDocumentSummary, salesLineInput, salesShipTo } from './common.js';

/**
 * Recurring invoices (T-1306). A profile holds an invoice template and a
 * schedule; each run saves a draft invoice (or posts it, per the review policy).
 */
export const recurringStatus = z.enum(['active', 'paused', 'ended']);
export type RecurringStatus = z.infer<typeof recurringStatus>;

export const recurringUnit = z.enum(['week', 'month', 'year']);
export type RecurringUnit = z.infer<typeof recurringUnit>;

export const recurringPauseReason = z.enum(['manual', 'owner_no_access', 'generation_failed']);
export type RecurringPauseReason = z.infer<typeof recurringPauseReason>;

/** The invoice a profile generates. No date (each run supplies it) and no links. `dueDays` replaces a fixed due date. */
export const salesInvoiceTemplate = z
  .object({
    customerId: z.string().uuid(),
    placeOfSupply: z.string().trim().regex(/^\d{2}$/, VALIDATION_CODES.STATE_CODE_INVALID).optional(),
    shipTo: salesShipTo.nullish(),
    pricesIncludeTax: z.boolean().optional(),
    customerReference: z.string().trim().max(60, VALIDATION_CODES.TOO_LONG).nullish(),
    notes: z.string().trim().max(2000, VALIDATION_CODES.TOO_LONG).nullish(),
    terms: z.string().trim().max(2000, VALIDATION_CODES.TOO_LONG).nullish(),
    godownId: z.string().uuid().nullish(),
    salesLedgerId: z.string().uuid().nullish(),
    dueDays: z.number().int().min(0).max(365).nullish(),
    lines: z
      .array(salesLineInput.omit({ sourceLineId: true }))
      .min(1, VALIDATION_CODES.TOO_FEW)
      .max(500, VALIDATION_CODES.TOO_MANY),
  })
  .strict();
export type SalesInvoiceTemplate = z.infer<typeof salesInvoiceTemplate>;

export const recurringScheduleInput = z
  .object({
    unit: recurringUnit,
    every: z.number().int().min(1, VALIDATION_CODES.TOO_SMALL).max(12, VALIDATION_CODES.TOO_LARGE),
    /** Required for month and year; a day past the month's end runs on its last day. */
    dayOfMonth: z.number().int().min(1, VALIDATION_CODES.TOO_SMALL).max(31, VALIDATION_CODES.TOO_LARGE).nullish(),
    startDate: isoDateString,
    endDate: isoDateString.nullish(),
    maxOccurrences: z.number().int().min(1, VALIDATION_CODES.TOO_SMALL).max(1000, VALIDATION_CODES.TOO_LARGE).nullish(),
  })
  .strict();
export type RecurringScheduleInput = z.infer<typeof recurringScheduleInput>;

export const recurringProfileBody = z
  .object({
    name: z.string().trim().min(1, VALIDATION_CODES.REQUIRED).max(120, VALIDATION_CODES.TOO_LONG),
    template: salesInvoiceTemplate,
    schedule: recurringScheduleInput,
  })
  .strict();
export type RecurringProfileBody = z.infer<typeof recurringProfileBody>;

export const updateRecurringProfileBody = recurringProfileBody.extend({ expectedVersion });
export type UpdateRecurringProfileBody = z.infer<typeof updateRecurringProfileBody>;

export const recurringPauseBody = z.object({ expectedVersion }).strict();
export const recurringEndBody = z.object({ expectedVersion }).strict();
/** `catchUp` generates the runs missed while paused; otherwise the schedule resumes from the next date. */
export const recurringResumeBody = z.object({ expectedVersion, catchUp: z.boolean().optional() }).strict();
export type RecurringResumeBody = z.infer<typeof recurringResumeBody>;

export const recurringRunNowBody = z.object({}).strict();

export const recurringListQuery = listQuery.omit({ sort: true }).extend({
  status: recurringStatus.optional(),
  customerId: z.string().uuid().optional(),
  sort: z.enum(['name', 'nextRunDate']).default('nextRunDate'),
  order: z.enum(['asc', 'desc']).default('asc'),
});
export type RecurringListQuery = z.infer<typeof recurringListQuery>;

const nameRef = z.object({ id: z.string().uuid(), name: z.string() });

export const recurringProfileView = z.object({
  id: z.string().uuid(),
  name: z.string(),
  status: recurringStatus,
  pausedReason: recurringPauseReason.nullable(),
  customer: nameRef,
  schedule: recurringScheduleInput,
  nextRunDate: z.string().nullable(),
  /** The next six run dates. */
  upcoming: z.array(z.string()).max(6),
  generatedCount: z.number().int(),
  owner: nameRef,
  lastRunAt: z.string().nullable(),
  lastError: z.object({ code: z.string(), at: z.string() }).nullable(),
  /** Computed now, for display. */
  templateTotals: z.object({ taxableTotal: z.string(), grandTotal: z.string() }),
  version: z.number().int(),
  createdAt: z.string(),
});
export type RecurringProfileView = z.infer<typeof recurringProfileView>;

export const recurringProfileDetail = recurringProfileView.extend({
  template: salesInvoiceTemplate,
  recentInvoices: z.array(salesDocumentSummary).max(10),
});
export type RecurringProfileDetail = z.infer<typeof recurringProfileDetail>;

export const recurringRunNowResponse = z.object({
  profile: recurringProfileView,
  generated: z.array(z.object({ id: z.string().uuid(), date: z.string() })),
});
export type RecurringRunNowResponse = z.infer<typeof recurringRunNowResponse>;
