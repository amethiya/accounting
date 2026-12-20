import { z } from 'zod';

import { paginated } from '../pagination.js';
import { reviewActor } from '../review/read.js';

/**
 * T-1801 - client requests (M42): voucher queries, document requests and client questions between a company and its
 * accounting firm. Status (`open` / `resolved` / `cancelled`) and whose turn it is (`waitingOn`) are separate.
 * People are shaped by who is looking (Q-REV-06 A, the `reviewActor` rule): a client sees the firm, not the person.
 */

export const CLIENT_REQUEST_KINDS = ['query', 'document', 'question'] as const;
export const CLIENT_REQUEST_STATUSES = ['open', 'resolved', 'cancelled'] as const;
export const CLIENT_REQUEST_SIDES = ['client', 'practice'] as const;
export const CLIENT_REQUEST_PRIORITIES = ['normal', 'high'] as const;
export const CLIENT_REQUEST_TITLE_MIN = 3;
export const CLIENT_REQUEST_TITLE_MAX = 150;
export const CLIENT_REQUEST_BODY_MAX = 4000;
export const CLIENT_REQUEST_NOTE_MAX = 1000;
export const CLIENT_REQUEST_PERIOD_LABEL_MAX = 60;

export const clientRequestKind = z.enum(CLIENT_REQUEST_KINDS);
export type ClientRequestKind = z.infer<typeof clientRequestKind>;
export const clientRequestStatus = z.enum(CLIENT_REQUEST_STATUSES);
export type ClientRequestStatus = z.infer<typeof clientRequestStatus>;
export const clientRequestSide = z.enum(CLIENT_REQUEST_SIDES);
export type ClientRequestSide = z.infer<typeof clientRequestSide>;
export const clientRequestPriority = z.enum(CLIENT_REQUEST_PRIORITIES);
export type ClientRequestPriority = z.infer<typeof clientRequestPriority>;
export const clientRequestMessageVisibility = z.enum(['shared', 'internal']);
export type ClientRequestMessageVisibility = z.infer<typeof clientRequestMessageVisibility>;
export const clientRequestEvent = z.enum(['raised', 'resolved', 'cancelled', 'reopened']);
export type ClientRequestEvent = z.infer<typeof clientRequestEvent>;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const title = z.string().trim().min(CLIENT_REQUEST_TITLE_MIN).max(CLIENT_REQUEST_TITLE_MAX);
const body = z.string().trim().min(1).max(CLIENT_REQUEST_BODY_MAX);

/** `?kind[]=a&kind[]=b`, `?kind=a&kind=b` and `?kind=a,b` all mean the same. */
const multi = <T extends z.ZodTypeAny>(inner: T) =>
  z.preprocess((v) => {
    if (v === undefined) return undefined;
    const list = Array.isArray(v) ? v : [v];
    return list.flatMap((s) => (typeof s === 'string' ? s.split(',') : [s])).filter((s) => s !== '');
  }, z.array(inner).max(10).optional());

// -------------------------------------------------------------------- bodies

/** The linked item: a review document type (`sales_invoice`, ...) or `voucher`. Checked by the service. */
export const clientRequestLink = z.object({ type: z.string().min(1).max(41), id: z.string().uuid() }).strict();
export type ClientRequestLink = z.infer<typeof clientRequestLink>;

export const createClientRequestBody = z
  .object({
    kind: clientRequestKind,
    title,
    body,
    dueOn: isoDate.optional(),
    priority: clientRequestPriority.optional(),
    periodLabel: z.string().trim().min(1).max(CLIENT_REQUEST_PERIOD_LABEL_MAX).optional(),
    link: clientRequestLink.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    // A link on a `document` request is refused by the service as CLIENT_REQUEST_LINK_INVALID { reason: 'not_allowed_for_kind' } (T-1801 AC 2).
    if (v.kind !== 'document' && v.periodLabel !== undefined) ctx.addIssue({ code: 'custom', path: ['periodLabel'], message: 'NOT_ALLOWED_FOR_KIND' });
  });
export type CreateClientRequestBody = z.infer<typeof createClientRequestBody>;

export const updateClientRequestBody = z
  .object({
    title: title.optional(),
    dueOn: isoDate.nullable().optional(),
    priority: clientRequestPriority.optional(),
    expectedVersion: z.number().int().min(1),
  })
  .strict()
  .refine((v) => v.title !== undefined || v.dueOn !== undefined || v.priority !== undefined, { message: 'NOTHING_TO_UPDATE' });
export type UpdateClientRequestBody = z.infer<typeof updateClientRequestBody>;

export const replyClientRequestBody = z
  .object({ body, visibility: clientRequestMessageVisibility.default('shared') })
  .strict();
export type ReplyClientRequestBody = z.infer<typeof replyClientRequestBody>;

/** Resolve, cancel and reopen. */
export const transitionClientRequestBody = z
  .object({ note: z.string().trim().min(1).max(CLIENT_REQUEST_NOTE_MAX).optional(), expectedVersion: z.number().int().min(1) })
  .strict();
export type TransitionClientRequestBody = z.infer<typeof transitionClientRequestBody>;

export const clientRequestIdParams = z.object({ id: z.string().uuid() });
export type ClientRequestIdParams = z.infer<typeof clientRequestIdParams>;

export const CLIENT_REQUEST_SORTS = ['lastActivity:desc', 'dueOn:asc', 'createdAt:desc'] as const;

const listQueryShape = z.object({
  status: multi(clientRequestStatus),
  kind: multi(clientRequestKind),
  waitingOn: z.enum(['client', 'practice', 'me']).optional(),
  overdue: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  search: z.string().trim().min(2).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  sort: z.enum(CLIENT_REQUEST_SORTS).default('lastActivity:desc'),
});

/** Folds the `name[]` spelling into `name` before validation. */
export const clientRequestListQuery = z.preprocess((raw) => {
  if (!raw || typeof raw !== 'object') return raw;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = k.endsWith('[]') ? k.slice(0, -2) : k;
    const prev = out[key];
    out[key] = prev === undefined ? v : [...(Array.isArray(prev) ? prev : [prev]), ...(Array.isArray(v) ? v : [v])];
  }
  return out;
}, listQueryShape);
export type ClientRequestListQuery = z.infer<typeof listQueryShape>;

// --------------------------------------------------------------------- views

export const clientRequestLinkSummary = z.object({
  number: z.string().nullable(),
  date: z.string().nullable(),
  counterpartyName: z.string().nullable(),
  amount: z.string().nullable(),
});
export type ClientRequestLinkSummary = z.infer<typeof clientRequestLinkSummary>;

export const clientRequestSummaryView = z.object({
  id: z.string().uuid(),
  ref: z.string(),
  kind: clientRequestKind,
  status: clientRequestStatus,
  /** Meaningful only while `open`; kept as stored otherwise. */
  waitingOn: clientRequestSide,
  title: z.string(),
  priority: clientRequestPriority,
  dueOn: z.string().nullable(),
  overdue: z.boolean(),
  periodLabel: z.string().nullable(),
  link: z.object({ type: z.string(), id: z.string().uuid(), summary: clientRequestLinkSummary.nullable() }).nullable(),
  raisedBy: reviewActor,
  raisedSide: clientRequestSide,
  createdAt: z.string(),
  lastActivityAt: z.string(),
  /** Shared messages only for a client-side caller; includes internal notes for the practice side. */
  messageCount: z.number().int(),
  fileCount: z.number().int(),
  version: z.number().int(),
});
export type ClientRequestSummaryView = z.infer<typeof clientRequestSummaryView>;
export const clientRequestListResponse = paginated(clientRequestSummaryView);
export type ClientRequestListResponse = z.infer<typeof clientRequestListResponse>;

// --------------------------------------------------------------------- files (T-1802)

export const CLIENT_REQUEST_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const CLIENT_REQUEST_FILES_PER_MESSAGE = 5;
export const CLIENT_REQUEST_FILES_PER_REQUEST = 25;
/** A file the uploader may still remove (hours after upload). */
export const CLIENT_REQUEST_FILE_REMOVE_WINDOW_HOURS = 24;

/** What the web picker offers. The server decides by the file's leading bytes, never by these. */
export const CLIENT_REQUEST_FILE_TYPES = {
  extensions: ['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.xlsx', '.xls', '.csv'],
  mimeTypes: [
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'text/csv',
  ],
} as const;

export const clientRequestFileParams = z.object({ id: z.string().uuid(), fileId: z.string().uuid() });
export type ClientRequestFileParams = z.infer<typeof clientRequestFileParams>;

export const clientRequestFileContentQuery = z.object({ inline: z.enum(['1']).optional() });
export type ClientRequestFileContentQuery = z.infer<typeof clientRequestFileContentQuery>;

/** Text fields of the multipart upload (they come before the files). */
export const clientRequestFilesFields = z
  .object({ body: z.string().trim().min(1).max(CLIENT_REQUEST_BODY_MAX).optional(), visibility: clientRequestMessageVisibility.default('shared') })
  .strict();
export type ClientRequestFilesFields = z.infer<typeof clientRequestFilesFields>;

export const clientRequestFileView = z.object({
  id: z.string().uuid(),
  messageId: z.string().uuid(),
  fileName: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int(),
  uploadedBy: reviewActor,
  createdAt: z.string(),
  /** Removed by the uploader; the row stays as a "file removed" marker and its bytes cannot be downloaded. */
  removed: z.boolean(),
});
export type ClientRequestFileView = z.infer<typeof clientRequestFileView>;
export const clientRequestFileListResponse = z.array(clientRequestFileView);

/** @deprecated name kept for T-1801 imports; same shape as `clientRequestFileView`. */
export const clientRequestMessageFile = clientRequestFileView;
export type ClientRequestMessageFile = ClientRequestFileView;

export const clientRequestMessageView = z.object({
  id: z.string().uuid(),
  kind: z.enum(['message', 'event']),
  event: clientRequestEvent.optional(),
  visibility: clientRequestMessageVisibility,
  body: z.string().nullable(),
  author: reviewActor,
  side: clientRequestSide,
  at: z.string(),
  files: z.array(clientRequestMessageFile),
});
export type ClientRequestMessageView = z.infer<typeof clientRequestMessageView>;

export const clientRequestCapabilities = z.object({
  canReply: z.boolean(),
  canReplyInternal: z.boolean(),
  canResolve: z.boolean(),
  canCancel: z.boolean(),
  canReopen: z.boolean(),
  canEdit: z.boolean(),
  canAttach: z.boolean(),
});
export type ClientRequestCapabilities = z.infer<typeof clientRequestCapabilities>;

export const clientRequestDetailView = z.object({
  request: clientRequestSummaryView,
  messages: z.array(clientRequestMessageView),
  capabilities: clientRequestCapabilities,
});
export type ClientRequestDetailView = z.infer<typeof clientRequestDetailView>;

export const clientRequestCountsView = z.object({
  waitingOnMe: z.number().int(),
  waitingOnOther: z.number().int(),
  overdue: z.number().int(),
  resolvedLast30: z.number().int(),
});
export type ClientRequestCountsView = z.infer<typeof clientRequestCountsView>;
