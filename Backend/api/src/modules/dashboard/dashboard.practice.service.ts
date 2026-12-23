import {
  PRACTICE_DASHBOARD_CLIENT_ROWS,
  type ClientHealthLevel,
  type PracticeDashboardClientRow,
  type PracticeDashboardView,
} from '@books/shared';
import type { PoolClient } from 'pg';

import { assessClient, compareClients } from './dashboard.health.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import * as requestsPractice from '../client-requests/client-requests.practice.service.js';
import * as gstPractice from '../gst/gst.practice.service.js';
import * as reviewQueue from '../review/review.queue.service.js';
import * as tasksService from '../tasks/tasks.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-2703 - the accountant's morning view. Orchestration only: every figure comes from the owning module's service
 * (review queue, client requests, firm tasks, GST board), each applying the same reach (active engagement + staff
 * assignment). No cache (Q-DASH-06).
 */

const todayIst = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

const later = (a: string | null, b: string | null): string | null => (a === null ? b : b === null ? a : a > b ? a : b);

interface PracticeInput {
  client: PoolClient;
  userId: string;
  tenancy: TenancyContext;
  ip?: string;
  requestId?: string;
}

type QueueCtx = Awaited<ReturnType<typeof reviewQueue.buildQueueCtx>>;
type TaskFigures = Awaited<ReturnType<typeof tasksService.clientFigures>>[number];

export interface ClientHealthRow {
  row: PracticeDashboardClientRow;
  gst: Awaited<ReturnType<typeof gstPractice.board>>[number];
  /** `null` without `tasks.view`. */
  tasks: TaskFigures | null;
}

/**
 * Every client the caller can reach, in name order, with its verdict. The home page (T-2703) and the client overview (T-2621)
 * both read it, so a client can never look fine on one and late on the other.
 */
async function assessClients(input: PracticeInput, queueCtx: QueueCtx, ageing: Awaited<ReturnType<typeof reviewQueue.queueAgeing>>): Promise<ClientHealthRow[]> {
  const base = { client: input.client, userId: input.userId, tenancy: input.tenancy };
  const canTasks = queueCtx.permissions.has('tasks.view');
  const requests = canTasks ? new Map((await requestsPractice.countsByClient(await requestsPractice.buildCtx(base))).map((c) => [c.companyId, c])) : null;
  const tasks = canTasks ? new Map((await tasksService.clientFigures(await tasksService.buildCtx(base))).map((c) => [c.company.id, c])) : null;
  // GST board rows double as the reachable-client roster (active engagements, staff rule): gst `company.view` = this route's key.
  const roster = await gstPractice.board(gstPractice.buildCtx(base));

  const byClient = new Map(ageing.byClient.map((c) => [c.companyId, c]));
  const today = todayIst();
  return roster.map((g) => {
    const q = byClient.get(g.company.id);
    const submitted = q?.submitted ?? 0;
    const overSla = q?.overSla ?? 0;
    const asked = requests?.get(g.company.id);
    const openRequests = requests ? (asked?.open ?? 0) : null;
    const overdueRequests = requests ? (asked?.overdue ?? 0) : null;
    const work = tasks?.get(g.company.id) ?? null;
    const overdueTasks = work?.overdue ?? null;
    const cells = [g.gstr1, g.gstr3b].filter((c): c is NonNullable<typeof c> => c !== null);
    const verdict = assessClient({ submitted, overSla, openRequests, overdueRequests, overdueTasks, returns: cells, today });
    const cell = (c: typeof g.gstr1) => (c ? { status: c.status, due: c.due, overdue: c.overdue } : null);
    return {
      gst: g,
      tasks: work,
      row: {
        company: { id: g.company.id, name: g.company.name, gstin: g.company.gstin },
        health: verdict.health,
        reasons: verdict.reasons,
        submitted,
        overSla,
        oldestSubmittedAt: q?.oldestSubmittedAt ?? null,
        openRequests,
        overdueRequests,
        overdueTasks,
        gst: cells.length > 0 ? { period: g.period, gstr1: cell(g.gstr1), gstr3b: cell(g.gstr3b) } : null,
        lastActivityAt: later(q?.lastSubmittedAt ?? null, asked?.lastActivityAt ?? null),
      },
    };
  });
}

/** T-2621: the same rows for the client overview. */
export async function clientHealth(input: PracticeInput): Promise<ClientHealthRow[]> {
  const queueCtx = await reviewQueue.buildQueueCtx(input);
  return assessClients(input, queueCtx, await reviewQueue.queueAgeing(queueCtx));
}

/** Attention first, then watch, then on track; the longest waiting first inside each. */
export const byUrgency = (a: ClientHealthRow, b: ClientHealthRow): number =>
  compareClients({ ...a.row, name: a.row.company.name }, { ...b.row, name: b.row.company.name });

export async function practiceDashboard(input: PracticeInput): Promise<PracticeDashboardView> {
  const { tenancy } = input;
  if (tenancy.scopeType !== 'ca_firm' || !tenancy.scopeId || tenancy.caFirmId !== tenancy.scopeId) throw new AppError('TENANCY_SCOPE_FORBIDDEN');

  const queueCtx = await reviewQueue.buildQueueCtx(input);
  const firmId = queueCtx.firmId;
  const firm = await tenancyService.describeScope(input.client, { scopeType: 'ca_firm', scopeId: firmId });

  const summary = await reviewQueue.getSummary(queueCtx, {} as Parameters<typeof reviewQueue.getSummary>[1]);
  const ageing = await reviewQueue.queueAgeing(queueCtx);

  let requests: PracticeDashboardView['requests'] = null;
  if (queueCtx.permissions.has('tasks.view')) {
    const sum = await requestsPractice.summary(await requestsPractice.buildCtx({ client: input.client, userId: input.userId, tenancy }));
    requests = { ...sum, open: sum.waitingOnPractice + sum.waitingOnClient };
  }

  const all = await assessClients(input, queueCtx, ageing);
  const count = (h: ClientHealthLevel): number => all.filter((c) => c.row.health === h).length;
  const rows = [...all].sort(byUrgency).slice(0, PRACTICE_DASHBOARD_CLIENT_ROWS).map((c) => c.row);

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
