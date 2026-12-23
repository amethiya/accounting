import { isMonthItemDone, MONTH_LIST_DEFAULT, monthDueOn, MONTHS_SHOWN } from '@books/shared';
import type {
  CompanyMonthListBody,
  FirmMonthList,
  FirmMonthListView,
  MarkMonthBody,
  MonthView,
  PortalMonthsView,
  PracticeMonthListQuery,
  PracticeMonthListResponse,
  RemindMonthBody,
} from '@books/shared';
import type { PoolClient } from 'pg';

import { emitPortalEvent } from './customer-portal.events.js';
import * as repo from './customer-portal.months.repository.js';
import { assertReach, type FirmCtx } from './customer-portal.practice.service.js';
import { lastMonths, type PortalCtx } from './customer-portal.uploads.service.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import { recordOn, recordOnAcrossScopes } from '../audit/audit.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * The monthly paper list. The accounting firm says which papers it needs every month and by which day; each customer sees
 * what is still missing and says when a kind is complete. Reminders go out from the daily due-date check.
 */
const todayIst = (): string => new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** The months a company is asked about, newest first, each with its state on `today`. Empty when nothing is asked. */
export async function monthsOf(client: PoolClient, companyId: string, today: string, list?: repo.ListRow | null): Promise<MonthView[]> {
  const row = list === undefined ? await repo.findList(client, companyId) : list;
  if (!row?.kinds || row.dueDay === null) return [];
  const byMonth = new Map<string, MonthView>();
  const periods = lastMonths(MONTHS_SHOWN, new Date(`${today}T06:00:00Z`));
  for (const i of await repo.listItems(client, companyId, periods)) {
    const month = byMonth.get(i.period) ?? { period: i.period, dueOn: monthDueOn(i.period, row.dueDay), state: 'open' as const, items: [] };
    month.items.push({ kind: i.kind, state: i.state, papers: i.papers, note: i.state === 'again' ? i.note : null, markedAt: i.markedAt?.toISOString() ?? null, markedByName: i.markedByName });
    byMonth.set(i.period, month);
  }
  return [...byMonth.values()].map((m) => ({ ...m, state: m.items.every(isMonthItemDone) ? 'complete' : m.dueOn < today ? 'late' : 'open' }));
}

const has = (ctx: PortalCtx, key: PermissionKey): boolean => ctx.permissions.has(key);
const isPractice = (ctx: PortalCtx): boolean => ctx.via.scopeType === 'ca_firm';

export async function months(ctx: PortalCtx): Promise<PortalMonthsView> {
  const list = await repo.findList(ctx.client, ctx.companyId);
  return {
    accountant: list?.firmName ?? null,
    on: Boolean(list?.kinds),
    list: list
      ? {
          mode: list.mode,
          kinds: list.kinds ?? MONTH_LIST_DEFAULT.kinds,
          dueDay: list.dueDay ?? MONTH_LIST_DEFAULT.dueDay,
          startMonth: list.startMonth ?? lastMonths(1)[0]!,
        }
      : null,
    months: await monthsOf(ctx.client, ctx.companyId, todayIst(), list),
    can: { mark: has(ctx, 'portal.create'), askAgain: isPractice(ctx) && has(ctx, 'portal.approve'), changeList: isPractice(ctx) && has(ctx, 'portal.approve') },
  };
}

export async function mark(ctx: PortalCtx, body: MarkMonthBody): Promise<PortalMonthsView> {
  if (body.state === 'again') {
    if (!isPractice(ctx)) throw new AppError('PORTAL_LIST_PRACTICE_ONLY');
    if (!has(ctx, 'portal.approve')) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'portal.approve' });
  }
  const month = (await monthsOf(ctx.client, ctx.companyId, todayIst())).find((m) => m.period === body.period);
  const item = month?.items.find((i) => i.kind === body.kind);
  if (!item) throw new AppError('PORTAL_MONTH_NOT_ASKED');
  // The accountant may have got the papers by hand; a customer who has nothing to send says so instead.
  if (body.state === 'all' && item.papers === 0 && !isPractice(ctx)) throw new AppError('PORTAL_MONTH_NOTHING_SENT');

  const note = body.state === 'again' ? body.note : null;
  await repo.mark(ctx.client, ctx.companyId, { period: body.period, kind: body.kind, state: body.state, note, userId: ctx.actor.userId });
  await recordOn(
    ctx.client,
    { action: AUDIT_ACTIONS.PORTAL_MONTH_MARKED, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: 'paper_month', entityId: ctx.companyId, summary: { period: body.period, kind: body.kind, state: body.state, ...(note ? { note } : {}) } },
    ctx.actor,
  );
  if (body.state === 'again') emitPortalEvent(ctx.client, { kind: 'month_again', companyId: ctx.companyId, actorId: ctx.actor.userId, count: 1, period: body.period, paperKind: body.kind });
  else if (!isPractice(ctx) && body.state !== 'open') emitPortalEvent(ctx.client, { kind: 'month_marked', companyId: ctx.companyId, actorId: ctx.actor.userId, count: 1, period: body.period });
  return months(ctx);
}

export async function setCompanyList(ctx: PortalCtx, body: CompanyMonthListBody): Promise<PortalMonthsView> {
  if (!isPractice(ctx)) throw new AppError('PORTAL_LIST_PRACTICE_ONLY');
  await repo.saveCompanyList(ctx.client, ctx.companyId, body, ctx.actor.userId);
  await recordOn(
    ctx.client,
    { action: AUDIT_ACTIONS.PORTAL_LIST_CHANGED, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: 'paper_list', entityId: ctx.companyId, summary: { ...body } },
    ctx.actor,
  );
  return months(ctx);
}

// ------------------------------------------------------------------ the firm

export async function firmList(ctx: FirmCtx): Promise<FirmMonthListView> {
  const list = (await repo.findFirmList(ctx.client, ctx.scope.firmId)) ?? { enabled: false, ...MONTH_LIST_DEFAULT, startMonth: lastMonths(1)[0]! };
  return { ...list, canChange: ctx.permissions.has('portal.share'), different: await repo.countDifferent(ctx.client, ctx.scope.firmId) };
}

export async function saveFirmList(ctx: FirmCtx, body: FirmMonthList): Promise<FirmMonthListView> {
  await repo.saveFirmList(ctx.client, ctx.scope.firmId, body, ctx.actor.userId);
  await recordOnAcrossScopes(
    ctx.client,
    { action: AUDIT_ACTIONS.PORTAL_LIST_CHANGED, scopeType: 'ca_firm', scopeId: ctx.scope.firmId, entityType: 'paper_list', entityId: ctx.scope.firmId, summary: { ...body } },
    ctx.actor,
  );
  return firmList(ctx);
}

export async function practiceMonths(ctx: FirmCtx, q: PracticeMonthListQuery): Promise<PracticeMonthListResponse> {
  const { rows, total, totals } = await repo.listCustomers(ctx.client, ctx.scope, q, todayIst());
  const data = rows.map((r) => ({ company: { id: r.company_id, name: r.name }, state: r.state, dueOn: r.due_on, items: r.items ?? [] }));
  return { ...tenancyService.toPaginated(data, total, q.page, q.pageSize), totals };
}

/** A reminder now, on top of the automatic ones. Customers that are complete, or not asked, are left alone. */
export async function remind(ctx: FirmCtx, body: RemindMonthBody): Promise<{ reminded: number }> {
  const ids = [...new Set(body.companyIds)];
  await assertReach(ctx, ids);
  let reminded = 0;
  for (const companyId of ids) {
    const month = (await monthsOf(ctx.client, companyId, todayIst())).find((m) => m.period === body.period);
    if (!month || month.state === 'complete') continue;
    reminded += 1;
    await recordOnAcrossScopes(
      ctx.client,
      { action: AUDIT_ACTIONS.PORTAL_MONTH_REMINDED, scopeType: 'company', scopeId: companyId, companyId, entityType: 'paper_month', entityId: companyId, summary: { period: body.period } },
      ctx.actor,
    );
    emitPortalEvent(ctx.client, { kind: 'month_reminder', companyId, actorId: ctx.actor.userId, count: month.items.filter((i) => !isMonthItemDone(i)).length, period: body.period });
  }
  return { reminded };
}

// ------------------------------------------------------------------ for the daily check

/** Three days before, on the day, then every third day for a month, then weekly, until it is done. */
export function isReminderDay(dueOn: string, today: string): boolean {
  const days = Math.round((Date.parse(today) - Date.parse(dueOn)) / 86_400_000);
  if (days <= 0) return days === 0 || days === -3;
  return days <= 30 ? days % 3 === 0 : days % 7 === 0;
}
