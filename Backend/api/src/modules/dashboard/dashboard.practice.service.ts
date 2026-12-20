import {
  PRACTICE_DASHBOARD_CLIENT_ROWS,
  type PracticeDashboardClientRow,
  type PracticeDashboardView,
  type PracticeGstStatusRow,
} from '@books/shared';
import type { PoolClient } from 'pg';

import { assessClient, compareClients } from './dashboard.health.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import * as requestsPractice from '../client-requests/client-requests.practice.service.js';
import * as gstPractice from '../gst/gst.practice.service.js';
import * as reviewQueue from '../review/review.queue.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-2703 - the accountant's morning view. Orchestration only: every figure comes from the owning module's service
 * (review queue, client requests, GST board), each applying the same reach (active engagement + staff assignment).
 * No cache (Q-DASH-06).
 */

const MAX_PAGES = 20;
const todayIst = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

const later = (a: string | null, b: string | null): string | null => (a === null ? b : b === null ? a : a > b ? a : b);

export async function practiceDashboard(input: { client: PoolClient; userId: string; tenancy: TenancyContext; ip?: string; requestId?: string }): Promise<PracticeDashboardView> {
  const { tenancy } = input;
  if (tenancy.scopeType !== 'ca_firm' || !tenancy.scopeId || tenancy.caFirmId !== tenancy.scopeId) throw new AppError('TENANCY_SCOPE_FORBIDDEN');

  const queueCtx = await reviewQueue.buildQueueCtx(input);
  const firmId = queueCtx.firmId;
  const firm = await tenancyService.describeScope(input.client, { scopeType: 'ca_firm', scopeId: firmId });
  const canRequests = queueCtx.permissions.has('tasks.view');

  const summary = await reviewQueue.getSummary(queueCtx, {} as Parameters<typeof reviewQueue.getSummary>[1]);
  const ageing = await reviewQueue.queueAgeing(queueCtx);

  // Client requests (tasks.view): summary, open per client, overdue per client.
  let requests: PracticeDashboardView['requests'] = null;
  const openByClient = new Map<string, number>();
  const overdueByClient = new Map<string, number>();
  const requestActivity = new Map<string, string>();
  if (canRequests) {
    const rctx = await requestsPractice.buildCtx({ client: input.client, userId: input.userId, tenancy });
    const sum = await requestsPractice.summary(rctx);
    const facet = await requestsPractice.clients(rctx);
    for (const c of facet.clients) openByClient.set(c.companyId, c.waitingOnPractice + c.waitingOnClient);
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await requestsPractice.list(rctx, { page, pageSize: 100, overdue: true } as Parameters<typeof requestsPractice.list>[1]);
      for (const r of res.data) {
        overdueByClient.set(r.company.id, (overdueByClient.get(r.company.id) ?? 0) + 1);
        requestActivity.set(r.company.id, later(requestActivity.get(r.company.id) ?? null, r.lastActivityAt) ?? r.lastActivityAt);
      }
      if (page >= res.totalPages) break;
    }
    requests = { ...sum, open: sum.waitingOnPractice + sum.waitingOnClient };
  }

  // GST board rows double as the reachable-client roster (active engagements, staff rule): gst `company.view` = this route's key.
  const gctx = gstPractice.buildCtx({ client: input.client, userId: input.userId, tenancy });
  const roster: PracticeGstStatusRow[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await gstPractice.status(gctx, { page, pageSize: 100 });
    roster.push(...res.data);
    if (page >= res.totalPages) break;
  }

  const byClient = new Map(ageing.byClient.map((c) => [c.companyId, c]));
  const today = todayIst();
  const all: Array<PracticeDashboardClientRow & { name: string }> = roster.map((g) => {
    const q = byClient.get(g.company.id);
    const submitted = q?.submitted ?? 0;
    const overSla = q?.overSla ?? 0;
    const openRequests = canRequests ? (openByClient.get(g.company.id) ?? 0) : null;
    const overdueRequests = canRequests ? (overdueByClient.get(g.company.id) ?? 0) : null;
    const cells = [g.gstr1, g.gstr3b].filter((c): c is NonNullable<typeof c> => c !== null);
    const verdict = assessClient({ submitted, overSla, openRequests, overdueRequests, returns: cells, today });
    const cell = (c: typeof g.gstr1) => (c ? { status: c.status, due: c.due, overdue: c.overdue } : null);
    return {
      name: g.company.name,
      company: { id: g.company.id, name: g.company.name, gstin: g.company.gstin },
      health: verdict.health,
      reasons: verdict.reasons,
      submitted,
      overSla,
      oldestSubmittedAt: q?.oldestSubmittedAt ?? null,
      openRequests,
      overdueRequests,
      gst: cells.length > 0 ? { period: g.period, gstr1: cell(g.gstr1), gstr3b: cell(g.gstr3b) } : null,
      lastActivityAt: later(q?.lastSubmittedAt ?? null, requestActivity.get(g.company.id) ?? null),
    };
  });

  const count = (h: string): number => all.filter((c) => c.health === h).length;
  const rows = [...all]
    .sort(compareClients)
    .slice(0, PRACTICE_DASHBOARD_CLIENT_ROWS)
    .map(({ name: _name, ...row }) => row);

  return {
    firm: { id: firmId, name: firm?.name ?? '' },
    review: {
      submitted: summary.submitted.count,
      totalAmount: summary.submitted.totalAmount,
      overSla: summary.submitted.overSla,
      slaHours: summary.slaHours,
      oldestSubmittedAt: summary.submitted.oldestSubmittedAt,
      returned: summary.returned.count,
      ageing: ageing.buckets,
      byType: summary.byType,
    },
    requests,
    clients: { total: all.length, attention: count('attention'), watch: count('watch'), ok: count('ok'), rows },
    generatedAt: new Date().toISOString(),
  };
}
