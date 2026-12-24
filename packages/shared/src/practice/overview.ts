import { z } from 'zod';

import { clientHealthLevel, clientHealthReason } from '../dashboard/practice.js';
import { practiceGstReturnCell } from '../gst/returns/periods.js';
import { paginated } from '../pagination.js';
import { isoDate } from '../parser-contract.js';
import { statementUploadStatus } from '../statement/common.js';

/**
 * T-2621 (M18) - the client overview: one row per client the caller can reach, with the state of every kind of work side by
 * side. Status and counts only: no figure from a client's books crosses to the firm view. A section the caller may not see
 * is `null`, never zero.
 */

/** Each filter is also a key of `counts`, so a tile lists exactly the clients it counts. */
export const PRACTICE_CLIENT_FILTERS = [
  'attention',
  'watch',
  'ok',
  'gst_overdue',
  'review',
  'requests',
  'tasks_overdue',
  'statements_attention',
  'year_open',
  'no_staff',
] as const;
export type PracticeClientFilter = (typeof PRACTICE_CLIENT_FILTERS)[number];

export const practiceClientSummaryQuery = z.object({
  show: z.enum(PRACTICE_CLIENT_FILTERS).optional(),
  search: z.string().trim().min(1).max(100).optional(),
  /** `urgency` = the clients that need attention first. */
  sort: z.enum(['urgency', 'name']).default('urgency'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
export type PracticeClientSummaryQuery = z.infer<typeof practiceClientSummaryQuery>;

export const practiceClientStatements = z.object({
  /** Active bank accounts. */
  accounts: z.number().int(),
  /** Active bank accounts for which no statement was ever read. */
  accountsWithout: z.number().int(),
  /** Every account that has statements is covered at least up to this day. */
  coveredTo: isoDate.nullable(),
  /** Files still being read. */
  reading: z.number().int(),
  /** Files that failed or wait for someone to match their columns. */
  attention: z.number().int(),
});
export type PracticeClientStatements = z.infer<typeof practiceClientStatements>;

export const practiceClientSummaryRow = z.object({
  company: z.object({ id: z.string().uuid(), name: z.string(), gstin: z.string().nullable() }),
  /** The month the client's own financial year starts in (1-12). */
  financialYearStartMonth: z.number().int(),
  staff: z.array(z.object({ id: z.string().uuid(), name: z.string() })),
  health: clientHealthLevel,
  reasons: z.array(clientHealthReason),
  review: z.object({ waiting: z.number().int(), late: z.number().int() }),
  requests: z.object({ open: z.number().int(), overdue: z.number().int() }).nullable(),
  tasks: z.object({ open: z.number().int(), overdue: z.number().int(), nextDueOn: isoDate.nullable() }).nullable(),
  /** `null` when the client has no GSTIN. */
  gst: z.object({ period: z.string(), gstr1: practiceGstReturnCell, gstr3b: practiceGstReturnCell }).nullable(),
  /** The financial year that ended last. */
  yearEnd: z.object({ label: z.string(), status: z.enum(['closed', 'open', 'no_books']), ended: z.boolean() }),
  statements: practiceClientStatements.nullable(),
  lastActivityAt: z.string().nullable(),
});
export type PracticeClientSummaryRow = z.infer<typeof practiceClientSummaryRow>;

const counts = z.object(Object.fromEntries(PRACTICE_CLIENT_FILTERS.map((key) => [key, z.number().int()])) as Record<PracticeClientFilter, z.ZodNumber>);

export const practiceClientSummaryResponse = paginated(practiceClientSummaryRow).extend({
  /** Every client the caller can reach, whatever the filter. */
  clients: z.number().int(),
  counts,
  /** `assigned` = the caller sees only the clients they are put on. */
  visibility: z.enum(['all', 'assigned']),
});
export type PracticeClientSummaryResponse = z.infer<typeof practiceClientSummaryResponse>;

// ----------------------------------------------------------------- bank statements for many clients (T-2622)

/** How many files one go may hold. Each file is still its own upload into its own client. */
export const PRACTICE_STATEMENT_FILES_MAX = 50;

export const practiceClientBankAccounts = z.object({
  clients: z.array(
    z.object({
      id: z.string().uuid(),
      name: z.string(),
      accounts: z.array(z.object({ id: z.string().uuid(), name: z.string(), last4: z.string() })),
    }),
  ),
});
export type PracticeClientBankAccounts = z.infer<typeof practiceClientBankAccounts>;
export type PracticeStatementClient = PracticeClientBankAccounts['clients'][number];

export const PRACTICE_STATEMENT_FILTERS = ['reading', 'attention', 'read'] as const;
export type PracticeStatementFilter = (typeof PRACTICE_STATEMENT_FILTERS)[number];

export const practiceStatementUploadsQuery = z.object({
  show: z.enum(PRACTICE_STATEMENT_FILTERS).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type PracticeStatementUploadsQuery = z.infer<typeof practiceStatementUploadsQuery>;

export const practiceStatementUploadRow = z.object({
  id: z.string().uuid(),
  company: z.object({ id: z.string().uuid(), name: z.string() }),
  bankAccountName: z.string(),
  filename: z.string(),
  status: statementUploadStatus,
  failureCode: z.string().nullable(),
  /** The account number in the file does not end like the chosen account's. */
  accountMismatch: z.boolean(),
  periodFrom: isoDate.nullable(),
  periodTo: isoDate.nullable(),
  rowCount: z.number().int(),
  uploadedByName: z.string(),
  createdAt: z.string(),
});
export type PracticeStatementUploadRow = z.infer<typeof practiceStatementUploadRow>;
export const practiceStatementUploadsResponse = paginated(practiceStatementUploadRow);
export type PracticeStatementUploadsResponse = z.infer<typeof practiceStatementUploadsResponse>;
