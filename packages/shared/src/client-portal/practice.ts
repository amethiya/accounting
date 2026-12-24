import { z } from 'zod';

import { CLIENT_REQUEST_SORTS, clientRequestKind, clientRequestStatus, clientRequestSummaryView } from './requests.js';
import { paginated } from '../pagination.js';

/**
 * T-1803 - the practice's cross-client view of client requests (M42), firm scope, read-only. Acting on a request
 * uses the company routes (T-1801/T-1802) with the client's `X-Company-Id`.
 */

export const PRACTICE_CLIENT_REQUEST_CLIENTS_MAX = 500;

/** `?x[]=a&x[]=b`, `?x=a&x=b` and `?x=a,b` all mean the same. */
const multi = <T extends z.ZodTypeAny>(inner: T) =>
  z.preprocess((v) => {
    if (v === undefined) return undefined;
    const list = Array.isArray(v) ? v : [v];
    return list.flatMap((s) => (typeof s === 'string' ? s.split(',') : [s])).filter((s) => s !== '');
  }, z.array(inner).max(10).optional());

const shape = z.object({
  /** Defaults to open requests only. */
  status: multi(clientRequestStatus),
  kind: multi(clientRequestKind),
  waitingOn: z.enum(['client', 'practice']).optional(),
  companyId: z.string().uuid().optional(),
  overdue: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  search: z.string().trim().min(2).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  /** Free string here; the service rejects an unknown value as REQUEST_SORT_FIELD_INVALID. */
  sort: z.string().max(40).optional(),
});

/** Folds the `name[]` spelling into `name` before validation. */
export const practiceClientRequestListQuery = z.preprocess((raw) => {
  if (!raw || typeof raw !== 'object') return raw;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = k.endsWith('[]') ? k.slice(0, -2) : k;
    const prev = out[key];
    out[key] = prev === undefined ? v : [...(Array.isArray(prev) ? prev : [prev]), ...(Array.isArray(v) ? v : [v])];
  }
  return out;
}, shape);
export type PracticeClientRequestListQuery = z.infer<typeof shape>;
export const PRACTICE_CLIENT_REQUEST_SORTS = CLIENT_REQUEST_SORTS;

export const practiceClientRequestRow = clientRequestSummaryView.extend({
  company: z.object({ id: z.string().uuid(), name: z.string() }),
});
export type PracticeClientRequestRow = z.infer<typeof practiceClientRequestRow>;

export const practiceClientRequestListResponse = paginated(practiceClientRequestRow);
export type PracticeClientRequestListResponse = z.infer<typeof practiceClientRequestListResponse>;

export const practiceClientRequestSummaryView = z.object({
  waitingOnPractice: z.number().int(),
  waitingOnClient: z.number().int(),
  overdue: z.number().int(),
  resolvedLast7: z.number().int(),
});
export type PracticeClientRequestSummaryView = z.infer<typeof practiceClientRequestSummaryView>;

export const practiceClientRequestClientsResponse = z.object({
  clients: z.array(
    z.object({
      companyId: z.string().uuid(),
      name: z.string(),
      waitingOnPractice: z.number().int(),
      waitingOnClient: z.number().int(),
    }),
  ),
  truncated: z.boolean(),
});
export type PracticeClientRequestClientsResponse = z.infer<typeof practiceClientRequestClientsResponse>;
