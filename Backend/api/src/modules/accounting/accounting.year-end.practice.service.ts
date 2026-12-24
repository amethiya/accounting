import type { PracticeYearEndFilter, PracticeYearEndQuery, PracticeYearEndResponse, PracticeYearEndRow } from '@books/shared';
import type { PoolClient } from 'pg';

import { today } from './accounting.repository.js';
import { financialYearOf } from './accounting.rules.js';
import * as repo from './accounting.year-end.practice.repository.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-2006 (Q-YE-08 A) - which clients' books are closed for a year, and whose ITR working papers went out. Read-only.
 * Reach = actively engaged clients; a staff member without firm-wide reach sees only assigned clients (T-1101).
 */

export interface PracticeYearEndCtx {
  client: PoolClient;
  userId: string;
  firmId: string;
}

const FY_MIN = 2000;
const FY_MAX = 2100;

export function buildCtx(input: { client: PoolClient; userId: string; tenancy: TenancyContext }): PracticeYearEndCtx {
  const { tenancy } = input;
  if (tenancy.scopeType !== 'ca_firm' || !tenancy.scopeId || tenancy.caFirmId !== tenancy.scopeId) throw new AppError('TENANCY_SCOPE_REQUIRED');
  return { client: input.client, userId: input.userId, firmId: tenancy.scopeId };
}

const isFinal = (r: PracticeYearEndRow): boolean => r.lastPack !== null && !r.lastPack.provisional;
const isProvisionalOnly = (r: PracticeYearEndRow): boolean => r.lastPack?.provisional === true;

const FILTERS: Record<PracticeYearEndFilter, (r: PracticeYearEndRow) => boolean> = {
  closed: (r) => r.status === 'closed',
  open: (r) => r.status === 'open',
  no_books: (r) => r.status === 'no_books',
  not_exported: (r) => r.status === 'closed' && !isFinal(r),
  exported: isFinal,
  provisional_only: isProvisionalOnly,
};

function toRow(c: repo.YearEndClientRow, startYear: number, todayIso: string): PracticeYearEndRow {
  // The label and the year end follow the client's own start month, also when it has no books for the year.
  const own = financialYearOf(`${startYear}-${String(c.startMonth).padStart(2, '0')}-01`, c.startMonth);
  const final = c.finalPackAt !== null && c.finalPackBy !== null ? { exportedAt: c.finalPackAt, provisional: false, byName: c.finalPackBy } : null;
  const provisional = c.provisionalPackAt !== null && c.provisionalPackBy !== null ? { exportedAt: c.provisionalPackAt, provisional: true, byName: c.provisionalPackBy } : null;
  return {
    company: { id: c.companyId, name: c.name, entityType: c.entityType, pan: c.pan },
    financialYearId: c.financialYearId,
    fyLabel: c.fyLabel ?? own.label,
    yearEnded: todayIso > own.endDate,
    status: c.financialYearId === null ? 'no_books' : c.closedAt !== null ? 'closed' : 'open',
    closedAt: c.closedAt,
    closedByName: c.closedByName,
    lastPack: final ?? provisional,
    lastActivityAt: c.lastActivityAt,
  };
}

/** Every client the caller can reach, in name order, with the state of the year that starts in `fy`. */
export async function board(ctx: PracticeYearEndCtx, fy: number): Promise<PracticeYearEndRow[]> {
  if (fy < FY_MIN || fy > FY_MAX) throw new AppError('PRACTICE_YEAR_END_FY_INVALID');
  const wide = await tenancyService.hasFirmWideReach(ctx.client, ctx.userId, ctx.firmId);
  const todayIso = await today(ctx.client);
  return (await repo.listClients(ctx.client, { firmId: ctx.firmId, userId: ctx.userId, staffOnly: !wide }, fy)).map((c) => toRow(c, fy, todayIso));
}

export async function status(ctx: PracticeYearEndCtx, q: PracticeYearEndQuery): Promise<PracticeYearEndResponse> {
  const all = await board(ctx, q.fy);

  const needle = q.search?.toLowerCase();
  const rows = all
    .filter((r) => !needle || r.company.name.toLowerCase().includes(needle) || (r.company.pan ?? '').toLowerCase().includes(needle))
    .filter((r) => !q.status || FILTERS[q.status](r));
  // The work list first: open books of a year that has ended. The SQL already sorted by name and the sort is stable.
  const due = (r: PracticeYearEndRow): number => (r.status === 'open' && r.yearEnded ? 0 : 1);
  rows.sort((a, b) => due(a) - due(b));

  const start = (q.page - 1) * q.pageSize;
  const count = (f: (r: PracticeYearEndRow) => boolean): number => all.filter(f).length;
  return {
    data: rows.slice(start, start + q.pageSize),
    page: q.page,
    pageSize: q.pageSize,
    total: rows.length,
    totalPages: Math.max(1, Math.ceil(rows.length / q.pageSize)),
    summary: {
      clients: all.length,
      closed: count(FILTERS.closed),
      open: count(FILTERS.open),
      packExported: count(isFinal),
      packProvisionalOnly: count(isProvisionalOnly),
      noBooks: count(FILTERS.no_books),
    },
  };
}
