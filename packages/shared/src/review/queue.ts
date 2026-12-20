import { z } from 'zod';

import { reviewItemView } from './engine.js';
import { unsignedMoneyString } from '../masters/common.js';

/**
 * T-1101 — the practice review queue (M41): one cross-client list for a CA
 * firm. Keyset pagination (cursor, no total) because offset paging degrades
 * with depth and shifts under concurrent approvals at 500-1,000 clients
 * (a stated deviation from HANDOFF §6.5). Money is a decimal STRING.
 */

export const QUEUE_STATES = ['submitted', 'returned', 'decided'] as const;
export const queueState = z.enum(QUEUE_STATES);
export type QueueState = z.infer<typeof queueState>;

export const QUEUE_SORT_FIELDS = ['submittedAt', 'documentDate', 'amount', 'stateChangedAt'] as const;
export const QUEUE_MAX_COMPANY_FILTER = 50;
export const QUEUE_MAX_LIMIT = 100;
export const QUEUE_DEFAULT_LIMIT = 50;
export const QUEUE_CLIENTS_MAX_LIMIT = 50;
export const QUEUE_SEARCH_MIN = 2;
/** The `decided` tab shows what was approved or posted in this many days. */
export const QUEUE_DECIDED_DAYS = 30;
export const QUEUE_DEFAULT_SLA_HOURS = 48;
export const QUEUE_SLA_MIN_HOURS = 1;
export const QUEUE_SLA_MAX_HOURS = 720;

/** `?x[]=a&x[]=b`, `?x=a&x=b` and `?x=a,b` all mean the same. */
const multi = <T extends z.ZodTypeAny>(inner: T, max: number) =>
  z.preprocess((v) => {
    if (v === undefined) return undefined;
    const list = Array.isArray(v) ? v : [v];
    return list.flatMap((s) => (typeof s === 'string' ? s.split(',') : [s])).filter((s) => s !== '');
  }, z.array(inner).max(max).optional());

const flag = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean());
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Folds the `name[]` spelling into `name` before validation. */
const foldBrackets = (raw: unknown): unknown => {
  if (!raw || typeof raw !== 'object') return raw;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = k.endsWith('[]') ? k.slice(0, -2) : k;
    const prev = out[key];
    out[key] = prev === undefined ? v : [...(Array.isArray(prev) ? prev : [prev]), ...(Array.isArray(v) ? v : [v])];
  }
  return out;
};

const searchText = z.string().trim().min(QUEUE_SEARCH_MIN).max(100);

const queueFilterShape = {
  companyId: multi(z.string().uuid(), QUEUE_MAX_COMPANY_FILTER),
  documentType: multi(z.string().min(1).max(41), 20),
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
  amountMin: unsignedMoneyString.optional(),
  amountMax: unsignedMoneyString.optional(),
  clean: flag.optional(),
  overSla: flag.optional(),
  search: searchText.optional(),
};

const queueListQueryShape = z.object({
  state: queueState.default('submitted'),
  ...queueFilterShape,
  /** `field:asc|desc`; the field is checked by the service (REQUEST_SORT_FIELD_INVALID). */
  sort: z
    .string()
    .regex(/^[a-zA-Z0-9_.]+:(asc|desc)$/)
    .optional(),
  cursor: z.string().min(1).max(1000).optional(),
  limit: z.coerce.number().int().min(1).max(QUEUE_MAX_LIMIT).default(QUEUE_DEFAULT_LIMIT),
});
export const queueListQuery = z.preprocess(foldBrackets, queueListQueryShape);
export type QueueListQuery = z.infer<typeof queueListQueryShape>;

/** The summary takes the same filters, minus state, cursor, sort and limit. */
const queueSummaryQueryShape = z.object(queueFilterShape);
export const queueSummaryQuery = z.preprocess(foldBrackets, queueSummaryQueryShape);
export type QueueSummaryQuery = z.infer<typeof queueSummaryQueryShape>;

// ------------------------------------------------------------------- views

export const queueCompanyRef = z.object({ id: z.string().uuid(), name: z.string(), gstin: z.string().nullable() });
export type QueueCompanyRef = z.infer<typeof queueCompanyRef>;

export const queueItemView = reviewItemView.extend({
  company: queueCompanyRef,
  /** Firm viewers see persons (T-1003 D2). */
  submittedBy: z.object({ kind: z.literal('person'), id: z.string().uuid(), name: z.string() }),
  ageHours: z.number().int(),
  overSla: z.boolean(),
  canApprove: z.boolean(),
});
export type QueueItemView = z.infer<typeof queueItemView>;

/** Keyset page envelope: no total count (the summary carries counts). */
export const cursorPage = <T extends z.ZodTypeAny>(item: T) =>
  z.object({ data: z.array(item), nextCursor: z.string().nullable(), limit: z.number().int() });

export const queueListResponse = cursorPage(queueItemView);
export type QueueListResponse = z.infer<typeof queueListResponse>;

export const queueSummaryView = z.object({
  submitted: z.object({
    count: z.number().int(),
    totalAmount: unsignedMoneyString,
    overSla: z.number().int(),
    clean: z.number().int(),
    oldestSubmittedAt: z.string().nullable(),
  }),
  returned: z.object({ count: z.number().int() }),
  byType: z.array(z.object({ documentType: z.string(), count: z.number().int() })),
  slaHours: z.number().int(),
});
export type QueueSummaryView = z.infer<typeof queueSummaryView>;

const queueClientsQueryShape = z.object({
  search: searchText.optional(),
  withPending: flag.default(true),
  cursor: z.string().min(1).max(1000).optional(),
  limit: z.coerce.number().int().min(1).max(QUEUE_CLIENTS_MAX_LIMIT).default(QUEUE_CLIENTS_MAX_LIMIT),
});
export const queueClientsQuery = queueClientsQueryShape;
export type QueueClientsQuery = z.infer<typeof queueClientsQueryShape>;

export const queueClientView = z.object({
  company: queueCompanyRef,
  submittedCount: z.number().int(),
  oldestSubmittedAt: z.string().nullable(),
});
export type QueueClientView = z.infer<typeof queueClientView>;

export const queueClientsResponse = cursorPage(queueClientView);
export type QueueClientsResponse = z.infer<typeof queueClientsResponse>;

// ---------------------------------------------------------- firm SLA setting

export const firmReviewSettingsView = z.object({
  /** 0 while the firm has no row yet (the default applies). */
  version: z.number().int(),
  slaHours: z.number().int(),
  updatedAt: z.string().nullable(),
  updatedBy: z.object({ id: z.string().uuid(), name: z.string() }).nullable(),
});
export type FirmReviewSettingsView = z.infer<typeof firmReviewSettingsView>;

export const updateFirmReviewSettingsBody = z.object({
  expectedVersion: z.number().int().min(0),
  slaHours: z.number().int().min(QUEUE_SLA_MIN_HOURS).max(QUEUE_SLA_MAX_HOURS),
});
export type UpdateFirmReviewSettingsBody = z.infer<typeof updateFirmReviewSettingsBody>;
