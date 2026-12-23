import { PRACTICE_DASHBOARD_GST_DUE_SOON_DAYS, type ClientHealthLevel, type ClientHealthReason } from '@books/shared';

/**
 * T-2703 D4 (Q-DASH-08) - THE one place the client health rule lives. Pure: no I/O, so changing the rule is a one-file edit.
 *   attention: a submitted item is past the firm SLA, a request is overdue, a firm task for the client is
 *              overdue (T-2621), or a GSTR-1 / GSTR-3B for the board period is overdue.
 *   watch:     something is waiting for review, a request is open, or a return is due within 7 days.
 *   ok:        none of the above.
 * `null` request and task inputs (caller lacks `tasks.view`) never produce a request or task reason.
 */
export interface HealthInput {
  submitted: number;
  overSla: number;
  openRequests: number | null;
  overdueRequests: number | null;
  overdueTasks: number | null;
  /** Unfiled return cells for the board period; `overdue` is the GST module's own verdict, `due` an ISO date. */
  returns: Array<{ status: string; due: string; overdue: boolean }>;
  /** Today in IST, `YYYY-MM-DD`. */
  today: string;
}

export interface HealthVerdict {
  health: ClientHealthLevel;
  reasons: ClientHealthReason[];
}

const addDays = (iso: string, days: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export function assessClient(i: HealthInput): HealthVerdict {
  const unfiled = i.returns.filter((r) => r.status !== 'filed');
  const soonEnd = addDays(i.today, PRACTICE_DASHBOARD_GST_DUE_SOON_DAYS);
  const attention: ClientHealthReason[] = [];
  const watch: ClientHealthReason[] = [];
  if (i.overSla > 0) attention.push('over_sla');
  if ((i.overdueRequests ?? 0) > 0) attention.push('overdue_requests');
  if ((i.overdueTasks ?? 0) > 0) attention.push('overdue_tasks');
  if (unfiled.some((r) => r.overdue)) attention.push('gst_overdue');
  if (i.submitted > 0) watch.push('pending_review');
  if ((i.openRequests ?? 0) > 0) watch.push('open_requests');
  if (unfiled.some((r) => !r.overdue && r.due >= i.today && r.due <= soonEnd)) watch.push('gst_due_soon');
  if (attention.length > 0) return { health: 'attention', reasons: [...attention, ...watch] };
  if (watch.length > 0) return { health: 'watch', reasons: watch };
  return { health: 'ok', reasons: [] };
}

const RANK: Record<ClientHealthLevel, number> = { attention: 0, watch: 1, ok: 2 };

/** attention -> watch -> ok, then the oldest waiting submission first, then name. */
export function compareClients(
  a: { health: ClientHealthLevel; oldestSubmittedAt: string | null; name: string },
  b: { health: ClientHealthLevel; oldestSubmittedAt: string | null; name: string },
): number {
  if (RANK[a.health] !== RANK[b.health]) return RANK[a.health] - RANK[b.health];
  if (a.oldestSubmittedAt !== b.oldestSubmittedAt) {
    if (a.oldestSubmittedAt === null) return 1;
    if (b.oldestSubmittedAt === null) return -1;
    return a.oldestSubmittedAt < b.oldestSubmittedAt ? -1 : 1;
  }
  return a.name.localeCompare(b.name);
}
