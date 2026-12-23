import { z } from 'zod';

import { companyEntityType } from '../company/profile.js';
import { paginated } from '../pagination.js';

/**
 * T-2006 - the firm's year-end board: per client, whether the books of one financial year are closed and whether the ITR
 * working papers were exported. Status only: no profit or other figure crosses from a client to the firm view.
 */
export const PRACTICE_YEAR_END_FILTERS = ['closed', 'open', 'no_books', 'not_exported', 'exported', 'provisional_only'] as const;
export type PracticeYearEndFilter = (typeof PRACTICE_YEAR_END_FILTERS)[number];

export const practiceYearEndQuery = z.object({
  /** The calendar year the financial year starts in, e.g. 2025 for April 2025 to March 2026. The service checks 2000-2100. */
  fy: z.coerce.number().int(),
  status: z.enum(PRACTICE_YEAR_END_FILTERS).optional(),
  search: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
export type PracticeYearEndQuery = z.infer<typeof practiceYearEndQuery>;

export const practiceYearEndRow = z.object({
  company: z.object({ id: z.string().uuid(), name: z.string(), entityType: companyEntityType.nullable(), pan: z.string().nullable() }),
  /** Null when the client has no books for this year. */
  financialYearId: z.string().uuid().nullable(),
  /** The client's own year: a January-December client's 2025 is January to December 2025. */
  fyLabel: z.string(),
  yearEnded: z.boolean(),
  status: z.enum(['closed', 'open', 'no_books']),
  closedAt: z.string().nullable(),
  closedByName: z.string().nullable(),
  /** The latest export; a final one counts only while the year is still closed. */
  lastPack: z.object({ exportedAt: z.string(), provisional: z.boolean(), byName: z.string() }).nullable(),
  lastActivityAt: z.string().nullable(),
});
export type PracticeYearEndRow = z.infer<typeof practiceYearEndRow>;

export const practiceYearEndResponse = paginated(practiceYearEndRow).extend({
  summary: z.object({
    clients: z.number().int(),
    closed: z.number().int(),
    open: z.number().int(),
    packExported: z.number().int(),
    packProvisionalOnly: z.number().int(),
    noBooks: z.number().int(),
  }),
});
export type PracticeYearEndResponse = z.infer<typeof practiceYearEndResponse>;
