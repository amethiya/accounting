import { z } from 'zod';

import { clientRequestCountsView, clientRequestSide, clientRequestSummaryView } from './requests.js';
import { reviewActor } from '../review/read.js';

/**
 * T-1804 - the client home summary: who the accountant is, what needs the client, what is still with the accountant
 * and what happened recently. One read-only composition; each section is null when the caller lacks its keys.
 */

export const CLIENT_HOME_ACTIVITY_DAYS = 30;
export const CLIENT_HOME_ACTIVITY_MAX = 15;
export const CLIENT_HOME_LATEST_RETURNED_MAX = 3;
export const CLIENT_HOME_TOP_REQUESTS_MAX = 5;
export const CLIENT_HOME_NOTE_MAX = 200;

export const clientHomeContext = z.object({
  companyName: z.string(),
  viewerSide: clientRequestSide,
  managingFirm: z.object({ id: z.string().uuid(), name: z.string() }).nullable(),
  reviewPolicy: z.enum(['practice', 'internal', 'none']),
});
export type ClientHomeContext = z.infer<typeof clientHomeContext>;

export const clientHomeReturned = z.object({
  reviewItemId: z.string().uuid(),
  documentType: z.string(),
  documentId: z.string().uuid(),
  label: z.string(),
  returnedAt: z.string(),
  note: z.string().nullable(),
});
export type ClientHomeReturned = z.infer<typeof clientHomeReturned>;

export const clientHomeSubmissions = z.object({
  returned: z.number().int(),
  waiting: z.number().int(),
  postedLast30: z.number().int(),
  latestReturned: z.array(clientHomeReturned),
});
export type ClientHomeSubmissions = z.infer<typeof clientHomeSubmissions>;

export const clientHomeRequests = z.object({
  counts: clientRequestCountsView,
  top: z.array(clientRequestSummaryView),
});
export type ClientHomeRequests = z.infer<typeof clientHomeRequests>;

export const CLIENT_ACTIVITY_EVENTS = ['returned', 'approved', 'reviewer_edited', 'voided', 'message', 'raised', 'resolved', 'cancelled', 'reopened'] as const;

export const clientActivityItem = z.object({
  at: z.string(),
  source: z.enum(['review', 'request']),
  event: z.enum(CLIENT_ACTIVITY_EVENTS),
  actor: reviewActor,
  target: z.object({
    kind: z.enum(['document', 'request']),
    id: z.string().uuid(),
    documentType: z.string().optional(),
    label: z.string(),
  }),
});
export type ClientActivityItem = z.infer<typeof clientActivityItem>;

export const clientHomeView = z.object({
  context: clientHomeContext,
  submissions: clientHomeSubmissions.nullable(),
  requests: clientHomeRequests.nullable(),
  activity: z.array(clientActivityItem),
});
export type ClientHomeView = z.infer<typeof clientHomeView>;
