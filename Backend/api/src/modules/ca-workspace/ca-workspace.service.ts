import type { PracticeClientFilter, PracticeClientSummaryQuery, PracticeClientSummaryResponse, PracticeClientSummaryRow } from '@books/shared';
import { PRACTICE_CLIENT_FILTERS } from '@books/shared';
import type { PoolClient } from 'pg';

import type { TenancyContext } from '../../common/context.js';
import * as yearEndPractice from '../accounting/accounting.year-end.practice.service.js';
import * as dashboardPractice from '../dashboard/dashboard.practice.service.js';
import { todayIst } from '../gst/gst.rules.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import * as statementPractice from '../statement/statement.practice.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-2621 (M18) - the client overview. Orchestration only: each figure comes from the module that owns it, and each of those
 * applies the same reach (active engagement, staff rule). Every reachable client is assessed on each request, because the
 * order and the tile counts need all of them; it is a handful of set-based queries whatever the firm's size.
 */

const APRIL = 4;

/** The start year of the April to March year that ended last. */
function lastEndedFy(today: string): number {
  const year = Number(today.slice(0, 4));
  return Number(today.slice(5, 7)) >= APRIL ? year - 1 : year - 2;
}

const later = (...dates: (string | null | undefined)[]): string | null => dates.reduce<string | null>((max, d) => (d && (max === null || d > max) ? d : max), null);

const MATCHES: Record<PracticeClientFilter, (r: PracticeClientSummaryRow) => boolean> = {
  attention: (r) => r.health === 'attention',
  watch: (r) => r.health === 'watch',
  ok: (r) => r.health === 'ok',
  gst_overdue: (r) => r.gst !== null && (r.gst.gstr1.overdue || r.gst.gstr3b.overdue),
  review: (r) => r.review.waiting > 0,
  requests: (r) => (r.requests?.open ?? 0) > 0,
  tasks_overdue: (r) => (r.tasks?.overdue ?? 0) > 0,
  statements_attention: (r) => (r.statements?.attention ?? 0) > 0,
  year_open: (r) => r.yearEnd.status === 'open' && r.yearEnd.ended,
  no_staff: (r) => r.staff.length === 0,
};

export async function clientSummary(
  input: { client: PoolClient; userId: string; tenancy: TenancyContext },
  q: PracticeClientSummaryQuery,
): Promise<PracticeClientSummaryResponse> {
  const { client, userId, tenancy } = input;
  const yearEndCtx = yearEndPractice.buildCtx(input); // also refuses any scope but a CA firm
  const { firmId } = yearEndCtx;
  const keys = await rbacService.getEffectivePermissions(userId, 'ca_firm', firmId);

  const health = await dashboardPractice.clientHealth({ client, userId, tenancy });
  if (q.sort === 'urgency') health.sort(dashboardPractice.byUrgency);
  const years = new Map((await yearEndPractice.board(yearEndCtx, lastEndedFy(todayIst()))).map((y) => [y.company.id, y]));
  const statements = keys.includes('statement.view') ? await statementPractice.stateByClient(await statementPractice.buildCtx(input)) : null;
  const profiles = await tenancyService.listClientProfiles(client, firmId);

  const all = health.map(({ row, gst, tasks }): PracticeClientSummaryRow => {
    const { id } = row.company;
    const year = years.get(id);
    const state = statements?.get(id);
    const profile = profiles.get(id);
    return {
      company: row.company,
      financialYearStartMonth: profile?.financialYearStartMonth ?? APRIL,
      staff: profile?.staff ?? [],
      health: row.health,
      reasons: row.reasons,
      review: { waiting: row.submitted, late: row.overSla },
      requests: row.openRequests !== null && row.overdueRequests !== null ? { open: row.openRequests, overdue: row.overdueRequests } : null,
      tasks: tasks ? { open: tasks.open, overdue: tasks.overdue, nextDueOn: tasks.next?.dueOn ?? null } : null,
      gst: gst.gstr1 && gst.gstr3b ? { period: gst.period, gstr1: gst.gstr1, gstr3b: gst.gstr3b } : null,
      yearEnd: { label: year?.fyLabel ?? '', status: year?.status ?? 'no_books', ended: year?.yearEnded ?? true },
      statements: statements
        ? {
            accounts: state?.accounts ?? 0,
            accountsWithout: state?.accountsWithout ?? 0,
            coveredTo: state?.coveredTo ?? null,
            reading: state?.reading ?? 0,
            attention: state?.attention ?? 0,
          }
        : null,
      lastActivityAt: later(row.lastActivityAt, gst.lastActivityAt, year?.lastActivityAt, state?.lastUploadAt),
    };
  });

  const needle = q.search?.toLowerCase();
  const rows = all
    .filter((r) => !needle || r.company.name.toLowerCase().includes(needle) || (r.company.gstin ?? '').toLowerCase().includes(needle))
    .filter((r) => !q.show || MATCHES[q.show](r));
  const start = (q.page - 1) * q.pageSize;
  return {
    data: rows.slice(start, start + q.pageSize),
    page: q.page,
    pageSize: q.pageSize,
    total: rows.length,
    totalPages: Math.max(1, Math.ceil(rows.length / q.pageSize)),
    clients: all.length,
    counts: Object.fromEntries(PRACTICE_CLIENT_FILTERS.map((key) => [key, all.filter(MATCHES[key]).length])) as PracticeClientSummaryResponse['counts'],
    visibility: (await tenancyService.hasFirmWideReach(client, userId, firmId)) ? 'all' : 'assigned',
  };
}
