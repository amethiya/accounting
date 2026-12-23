import {
  GST_FIRST_PERIOD,
  gstPeriod,
  periodRange,
  quarterOfMonth,
  type GstReturnType,
  type PracticeGstReturnCell,
  type PracticeGstStatusQuery,
  type PracticeGstStatusResponse,
  type PracticeGstStatusRow,
} from '@books/shared';
import type { PoolClient } from 'pg';

import { gstPeriodInvalid } from './gst.errors.js';
import { dueOf, loadDueDays } from './gst.periods.service.js';
import * as repo from './gst.practice.repository.js';
import { todayIst } from './gst.rules.service.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-1908 D7 (Q-GST-27 A) - the firm's monthly GST control sheet: whose GSTR-1 and GSTR-3B are pending for a period.
 * Read-only. Reach = actively engaged clients; a staff member without firm-wide reach sees only assigned clients (T-1101).
 */

export interface PracticeGstCtx {
  client: PoolClient;
  userId: string;
  firmId: string;
}

export function buildCtx(input: { client: PoolClient; userId: string; tenancy: TenancyContext }): PracticeGstCtx {
  const { tenancy } = input;
  if (tenancy.scopeType !== 'ca_firm' || !tenancy.scopeId || tenancy.caFirmId !== tenancy.scopeId) throw new AppError('TENANCY_SCOPE_REQUIRED');
  return { client: input.client, userId: input.userId, firmId: tenancy.scopeId };
}

/** The default is the previous month: the return currently being filed. */
function defaultPeriod(today: string): string {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** The period a client reports for the requested one: a quarterly client reports the quarter, a monthly client the month. */
function periodFor(requested: string, frequency: 'monthly' | 'quarterly'): string {
  const range = periodRange(requested);
  if (frequency === 'quarterly') return range.kind === 'quarter' ? requested : quarterOfMonth(requested);
  return range.kind === 'month' ? requested : range.months[range.months.length - 1]!;
}

/** Every client the caller can reach, in name order, with its returns for the period (default: the previous month). */
export async function board(ctx: PracticeGstCtx, period?: string): Promise<PracticeGstStatusRow[]> {
  const today = todayIst();
  const requested = period ?? defaultPeriod(today);
  if (!gstPeriod.safeParse(requested).success || periodRange(requested).months[0]! < GST_FIRST_PERIOD) throw gstPeriodInvalid();

  const wide = await tenancyService.hasFirmWideReach(ctx.client, ctx.userId, ctx.firmId);
  const clients = await repo.listClients(ctx.client, { firmId: ctx.firmId, userId: ctx.userId, staffOnly: !wide });
  const wanted = new Set<string>();
  for (const c of clients) wanted.add(periodFor(requested, c.frequency));
  const stored = await repo.listPeriods(ctx.client, clients.map((c) => c.companyId), [...wanted]);
  const days = await loadDueDays(ctx, periodRange(requested).to);

  const cell = (companyId: string, returnType: GstReturnType, period: string): PracticeGstReturnCell => {
    const hit = stored.find((s) => s.companyId === companyId && s.returnType === returnType && s.period === period);
    const st = hit?.status ?? 'open';
    const due = dueOf(returnType, period, st, days, today);
    return { status: st, filedOn: hit?.filedOn ?? null, due: due.date, overdue: due.overdue };
  };

  return clients.map((c) => {
    const registered = Boolean(c.gstin && c.stateCode);
    const period = periodFor(requested, c.frequency);
    return {
      company: { id: c.companyId, name: c.name, gstin: c.gstin, stateCode: c.stateCode },
      registered,
      frequency: c.frequency,
      period,
      gstr1: registered ? cell(c.companyId, 'gstr1', period) : null,
      gstr3b: registered ? cell(c.companyId, 'gstr3b', period) : null,
      lastActivityAt: c.lastActivityAt,
    };
  });
}

export async function status(ctx: PracticeGstCtx, q: PracticeGstStatusQuery): Promise<PracticeGstStatusResponse> {
  const all = await board(ctx, q.period);

  const cells = (r: PracticeGstStatusRow): PracticeGstReturnCell[] => [r.gstr1, r.gstr3b].filter((x): x is PracticeGstReturnCell => x !== null);
  const summary = {
    clients: all.length,
    gstr1Filed: all.filter((r) => r.gstr1?.status === 'filed').length,
    gstr3bFiled: all.filter((r) => r.gstr3b?.status === 'filed').length,
    pending: all.filter((r) => cells(r).some((c) => c.status !== 'filed')).length,
    overdue: all.filter((r) => cells(r).some((c) => c.overdue)).length,
    notRegistered: all.filter((r) => !r.registered).length,
  };

  const needle = q.search?.toLowerCase();
  let rows = needle ? all.filter((r) => r.company.name.toLowerCase().includes(needle) || (r.company.gstin ?? '').toLowerCase().includes(needle)) : all;
  if (q.status) {
    const f = q.status;
    rows = rows.filter((r) => {
      if (f === 'not_registered') return !r.registered;
      const cs = cells(r);
      if (cs.length === 0) return false;
      if (f === 'pending') return cs.some((c) => c.status === 'open');
      if (f === 'prepared') return cs.some((c) => c.status === 'prepared');
      if (f === 'unfiled') return cs.some((c) => c.status !== 'filed');
      if (f === 'gstr1_filed') return r.gstr1?.status === 'filed';
      if (f === 'gstr3b_filed') return r.gstr3b?.status === 'filed';
      if (f === 'filed') return cs.every((c) => c.status === 'filed');
      return cs.some((c) => c.overdue);
    });
  }
  const start = (q.page - 1) * q.pageSize;
  return {
    data: rows.slice(start, start + q.pageSize),
    page: q.page,
    pageSize: q.pageSize,
    total: rows.length,
    totalPages: Math.max(1, Math.ceil(rows.length / q.pageSize)),
    summary,
  };
}
