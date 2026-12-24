import { z } from 'zod';

import { practiceClientRequestSummaryView } from '../client-portal/practice.js';
import { unsignedMoneyString } from '../masters/common.js';

/**
 * T-2703 - practice dashboard contract (`GET /practice/dashboard`, ca_firm scope). Money is a decimal string.
 * `requests` and the request and task fields of a client row are `null` when the caller lacks `tasks.view`.
 */

export const PRACTICE_DASHBOARD_CLIENT_ROWS = 20;
export const PRACTICE_DASHBOARD_GST_DUE_SOON_DAYS = 7;

export const CLIENT_HEALTH_LEVELS = ['attention', 'watch', 'ok'] as const;
export const clientHealthLevel = z.enum(CLIENT_HEALTH_LEVELS);
export type ClientHealthLevel = z.infer<typeof clientHealthLevel>;

export const CLIENT_HEALTH_REASONS = ['over_sla', 'overdue_requests', 'overdue_tasks', 'gst_overdue', 'pending_review', 'open_requests', 'gst_due_soon'] as const;
export const clientHealthReason = z.enum(CLIENT_HEALTH_REASONS);
export type ClientHealthReason = z.infer<typeof clientHealthReason>;

const gstCell = z.object({ status: z.enum(['open', 'prepared', 'filed']), due: z.string(), overdue: z.boolean() }).nullable();

export const practiceDashboardClientRow = z.object({
  company: z.object({ id: z.string().uuid(), name: z.string(), gstin: z.string().nullable() }),
  health: clientHealthLevel,
  reasons: z.array(clientHealthReason),
  submitted: z.number().int(),
  overSla: z.number().int(),
  oldestSubmittedAt: z.string().nullable(),
  openRequests: z.number().int().nullable(),
  overdueRequests: z.number().int().nullable(),
  overdueTasks: z.number().int().nullable(),
  gst: z.object({ period: z.string(), gstr1: gstCell, gstr3b: gstCell }).nullable(),
  lastActivityAt: z.string().nullable(),
});
export type PracticeDashboardClientRow = z.infer<typeof practiceDashboardClientRow>;

export const practiceDashboardView = z.object({
  firm: z.object({ id: z.string().uuid(), name: z.string() }),
  review: z.object({
    submitted: z.number().int(),
    totalAmount: unsignedMoneyString,
    overSla: z.number().int(),
    slaHours: z.number().int(),
    oldestSubmittedAt: z.string().nullable(),
    returned: z.number().int(),
    ageing: z.object({ lt24h: z.number().int(), h24to72: z.number().int(), d3to7: z.number().int(), gt7d: z.number().int() }),
    byType: z.array(z.object({ documentType: z.string(), count: z.number().int() })),
  }),
  requests: practiceClientRequestSummaryView.extend({ open: z.number().int() }).nullable(),
  clients: z.object({
    total: z.number().int(),
    attention: z.number().int(),
    watch: z.number().int(),
    ok: z.number().int(),
    rows: z.array(practiceDashboardClientRow),
  }),
  generatedAt: z.string(),
});
export type PracticeDashboardView = z.infer<typeof practiceDashboardView>;
