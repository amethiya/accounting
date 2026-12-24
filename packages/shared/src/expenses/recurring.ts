import { z } from 'zod';

import { listQuery, paginated } from '../pagination.js';
import { expectedVersion } from '../sales/common.js';
import {
  recurringPauseReason,
  recurringScheduleInput,
  recurringStatus,
} from '../sales/recurring.js';
import { VALIDATION_CODES } from '../validation-codes.js';
import { expenseAmount, expenseNameRef, expensePaymentMode } from './common.js';
import { expenseSummary, expenseTemplate } from './documents.js';

/**
 * Recurring expenses (T-1506 endpoint table, written here once). A profile holds an expense template and
 * a schedule; each run saves a draft expense (never posts, T-1506 D3). The schedule input, status, unit
 * and pause-reason vocabulary are the sales ones, unchanged.
 */

export const expenseRecurringBody = z
  .object({
    name: z.string().trim().min(1, VALIDATION_CODES.REQUIRED).max(120, VALIDATION_CODES.TOO_LONG),
    template: expenseTemplate,
    schedule: recurringScheduleInput,
  })
  .strict();
export type ExpenseRecurringBody = z.infer<typeof expenseRecurringBody>;

export const updateExpenseRecurringBody = expenseRecurringBody.extend({ expectedVersion });
export type UpdateExpenseRecurringBody = z.infer<typeof updateExpenseRecurringBody>;

export const expenseRecurringPauseBody = z.object({ expectedVersion }).strict();
export const expenseRecurringEndBody = z.object({ expectedVersion }).strict();
/** `catchUp` generates the runs missed while paused; otherwise the schedule resumes from the next date. */
export const expenseRecurringResumeBody = z.object({ expectedVersion, catchUp: z.boolean().optional() }).strict();
export const expenseRecurringRunNowBody = z.object({}).strict();

export const expenseRecurringIdParams = z.object({ id: z.string().uuid() });

export const expenseRecurringListQuery = listQuery.omit({ sort: true }).extend({
  status: recurringStatus.optional(),
  partyId: z.string().uuid().optional(),
  sort: z.enum(['name', 'nextRunDate']).default('nextRunDate'),
  order: z.enum(['asc', 'desc']).default('asc'),
});
export type ExpenseRecurringListQuery = z.infer<typeof expenseRecurringListQuery>;

export const expenseRecurringView = z.object({
  id: z.string().uuid(),
  name: z.string(),
  status: recurringStatus,
  pausedReason: recurringPauseReason.nullable(),
  party: expenseNameRef.nullable(),
  vendorName: z.string().nullable(),
  categories: z.array(z.string()),
  paymentMode: expensePaymentMode,
  schedule: recurringScheduleInput,
  nextRunDate: z.string().nullable(),
  /** The next six run dates. */
  upcoming: z.array(z.string()).max(6),
  generatedCount: z.number().int(),
  owner: expenseNameRef,
  lastRunAt: z.string().nullable(),
  lastError: z.object({ code: z.string(), at: z.string() }).nullable(),
  /** Computed now, for display. */
  templateTotals: z.object({ taxableTotal: expenseAmount, grandTotal: expenseAmount }),
  version: z.number().int(),
  createdAt: z.string(),
});
export type ExpenseRecurringView = z.infer<typeof expenseRecurringView>;

export const expenseRecurringDetail = expenseRecurringView.extend({
  template: expenseTemplate,
  recentExpenses: z.array(expenseSummary).max(10),
});
export type ExpenseRecurringDetail = z.infer<typeof expenseRecurringDetail>;

export const expenseRecurringListResponse = paginated(expenseRecurringView);

export const expenseRecurringResponse = z.object({ profile: expenseRecurringView });
export type ExpenseRecurringResponse = z.infer<typeof expenseRecurringResponse>;

export const expenseRecurringRunNowResponse = z.object({
  profile: expenseRecurringView,
  generated: z.array(z.object({ id: z.string().uuid(), date: z.string() })),
});
export type ExpenseRecurringRunNowResponse = z.infer<typeof expenseRecurringRunNowResponse>;
