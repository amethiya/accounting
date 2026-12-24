import { z } from 'zod';

/** T-4205 D6: the platform view of uploaded-file retention (Q-PROC-05 A, Q-FU-03 A). Read-only. */
export const retentionRunTrigger = z.enum(['schedule', 'startup']);
export const retentionRunStatus = z.enum(['running', 'ok', 'failed']);

export const retentionRun = z.object({
  id: z.string().uuid(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  trigger: retentionRunTrigger,
  status: retentionRunStatus,
  statementFiles: z.number().int().nonnegative(),
  receiptFiles: z.number().int().nonnegative(),
  attachmentFiles: z.number().int().nonnegative(),
  bytesFreed: z.number().int().nonnegative(),
  errors: z.number().int().nonnegative(),
});
export type RetentionRun = z.infer<typeof retentionRun>;

export const retentionOverview = z.object({
  policy: z.object({ purgeAfterDays: z.number().int().positive(), booksRetentionYears: z.number().int().positive() }),
  /** Files whose discard/removal is already past the window and that the next run will delete. */
  pending: z.object({
    statementFiles: z.number().int().nonnegative(),
    receiptFiles: z.number().int().nonnegative(),
    attachmentFiles: z.number().int().nonnegative(),
  }),
  lastRun: retentionRun.nullable(),
  recentRuns: z.array(retentionRun),
  nextRunAt: z.string().nullable(),
});
export type RetentionOverview = z.infer<typeof retentionOverview>;
