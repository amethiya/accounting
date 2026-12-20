import { z } from 'zod';

import { money } from './common.js';

/** T-0403 — company-level statement summary ("312 of 1,204 transactions settled"). */
export const statementSummaryQuery = z.object({ bankAccountId: z.string().uuid().optional() });
export type StatementSummaryQuery = z.infer<typeof statementSummaryQuery>;

export const statementSummaryResponse = z.object({
  /** Visible rows that are not duplicates. */
  totalCount: z.number().int(),
  assignedCount: z.number().int(),
  unassignedCount: z.number().int(),
  unidentifiedUnassignedCount: z.number().int(),
  /** LIVE count of visible rows carrying the duplicate flag. */
  duplicateCount: z.number().int(),
  lowConfidenceUnassignedCount: z.number().int(),
  uploadsInFlight: z.number().int(),
  uploadsFailed: z.number().int(),
  uploadsNeedingMapping: z.number().int(),
  assignedPurchaseTotal: money,
  assignedSalesTotal: money,
});
export type StatementSummaryResponse = z.infer<typeof statementSummaryResponse>;
