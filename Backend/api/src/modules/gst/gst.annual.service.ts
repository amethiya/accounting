import {
  GST_FIRST_FY,
  GST_FIRST_PERIOD,
  type GstAnnualReturnView,
  type PracticeGstAnnualFilter,
  type PracticeGstAnnualQuery,
  type PracticeGstAnnualResponse,
  type PracticeGstAnnualRow,
  type SaveGstAnnualReturnBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './gst.annual.repository.js';
import { gstPeriodInvalid } from './gst.errors.js';
import { normaliseArn } from './gst.periods.service.js';
import * as practiceRepo from './gst.practice.repository.js';
import type { PracticeGstCtx } from './gst.practice.service.js';
import * as rulesRepo from './gst.rules.repository.js';
import { todayIst } from './gst.rules.service.js';
import { assertGstRegistered } from './gst.settings.service.js';
import type { GstCtx } from './gst.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import * as accountingService from '../accounting/accounting.service.js';
import { recordOn } from '../audit/audit.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import { asPlatform } from '../subscriptions/subscriptions.scope.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-5803 - the yearly GST return (GSTR-9): who needs it, by when, and whether it is done. Tracking only. The due date and
 * the turnover limits are effective-dated platform rules. The need is worked out from the sales in the books and can be
 * overruled for each client, because the books here may not hold every registration of the same business.
 */

const NOTHING_SAVED: GstAnnualReturnView = { need: 'auto', status: 'not_started', filedOn: null, arn: null, reconciliationFiled: false, note: null, version: 0 };

const yearFrom = (fy: number): string => `${fy}-04-01`;
const yearTo = (fy: number): string => `${fy + 1}-03-31`;
const currentFy = (today: string): number => Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < 4 ? 1 : 0);

function assertYear(fy: number, today: string): void {
  if (fy < GST_FIRST_FY || fy > currentFy(today)) throw gstPeriodInvalid();
}

// ------------------------------------------------------------------- one company

/** `keys` are what the caller may do in this company; marking as filed, or undoing it, needs `gst.approve` like the monthly returns. */
export async function save(ctx: GstCtx, keys: readonly PermissionKey[], fy: number, body: SaveGstAnnualReturnBody): Promise<GstAnnualReturnView> {
  const today = todayIst();
  assertYear(fy, today);
  const before = (await repo.find(ctx.client, ctx.companyId, fy)) ?? NOTHING_SAVED;
  const filed = body.status === 'filed';
  const next = {
    need: body.need,
    status: body.status,
    filedOn: filed ? body.filedOn : null,
    arn: filed ? normaliseArn(body.arn) : null,
    reconciliationFiled: filed && body.reconciliationFiled,
    note: body.note || null,
  };
  if (before.version !== body.expectedVersion) throw new AppError('GST_RETURN_VERSION_CONFLICT');

  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of ['need', 'status', 'filedOn', 'arn', 'reconciliationFiled'] as const) if (next[k] !== before[k]) changes[k] = { from: before[k], to: next[k] };
  const touchesFiling = ['filedOn', 'arn', 'reconciliationFiled'].some((k) => k in changes) || (changes.status !== undefined && (filed || before.status === 'filed'));
  if (touchesFiling && !keys.includes('gst.approve')) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'gst.approve' });
  if (filed) {
    await assertGstRegistered(ctx);
    // The return can only be filed once its year is over.
    if (next.filedOn === null || next.filedOn <= yearTo(fy) || next.filedOn > today) throw new AppError('GST_RETURN_FILED_ON_INVALID');
  }
  if (Object.keys(changes).length === 0 && next.note === before.note) return before;

  const saved = await repo.save(ctx.client, ctx.companyId, fy, next, body.expectedVersion, ctx.actor.userId);
  if (!saved) throw new AppError('GST_RETURN_VERSION_CONFLICT');
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.GST_ANNUAL_RETURN_SAVED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'gst_annual_return',
      entityId: `${ctx.companyId}:${fy}`,
      summary: { returnType: 'gstr9', fy, changes, ...(next.note !== before.note ? { changedFields: ['note'] } : {}) },
    },
    ctx.actor,
  );
  return saved;
}

// ------------------------------------------------------------------- the firm's board

/** Every GSTR-1 and GSTR-3B period of the year for a monthly or quarterly client. */
function periodsOf(fy: number, frequency: 'monthly' | 'quarterly'): string[] {
  if (frequency === 'quarterly') return [1, 2, 3, 4].map((q) => `${fy}-Q${q}`).filter((_, i) => fy > GST_FIRST_FY || i > 0);
  const months = Array.from({ length: 12 }, (_, i) => (i < 9 ? `${fy}-${String(i + 4).padStart(2, '0')}` : `${fy + 1}-${String(i - 8).padStart(2, '0')}`));
  return months.filter((m) => m >= GST_FIRST_PERIOD);
}

const FILTERS: Record<PracticeGstAnnualFilter, (r: PracticeGstAnnualRow) => boolean> = {
  to_file: (r) => r.need === 'needed' && r.record.status !== 'filed',
  overdue: (r) => r.overdue,
  check: (r) => r.need === 'check' && r.record.status !== 'filed',
  filed: (r) => r.record.status === 'filed',
  not_needed: (r) => r.need === 'not_needed' && r.record.status !== 'filed',
};
/** Late first, then what is to be filed, then what someone has to look at. */
const urgency = (r: PracticeGstAnnualRow): number => (r.overdue ? 0 : FILTERS.to_file(r) ? 1 : FILTERS.check(r) ? 2 : FILTERS.filed(r) ? 3 : 4);

/** All registrations of one business share its PAN, and the limit counts them together. */
const panOf = (gstin: string | null): string | null => (gstin ? gstin.slice(2, 12) : null);

export async function board(ctx: PracticeGstCtx, q: PracticeGstAnnualQuery): Promise<PracticeGstAnnualResponse> {
  const today = todayIst();
  const { fy } = q;
  assertYear(fy, today);
  const wide = await tenancyService.hasFirmWideReach(ctx.client, ctx.userId, ctx.firmId);
  const clients = await practiceRepo.listClients(ctx.client, { firmId: ctx.firmId, userId: ctx.userId, staffOnly: !wide });
  const ids = clients.map((c) => c.companyId);
  const records = await repo.listFor(ctx.client, ids, fy);
  const filedPeriods = (await practiceRepo.listPeriods(ctx.client, ids, [...new Set([...periodsOf(fy, 'monthly'), ...periodsOf(fy, 'quarterly')])])).filter((p) => p.status === 'filed');
  const rules = new Map((await rulesRepo.resolveAll(ctx.client, yearTo(fy))).map((r) => [r.key, r.value]));
  const limit = rules.get('gstr9_turnover_limit') ?? null;
  const reconciliationLimit = rules.get('gstr9c_turnover_limit') ?? null;
  const dueDay = rules.get('gstr9_due');
  const due = dueDay === undefined ? null : `${fy + 1}-${dueDay}`;

  // The firm's session cannot read its clients' books, so this one total is read for exactly the clients found above.
  // Only "over" or "under" leaves this function, never the figure.
  const sales = await asPlatform(ctx.client, () => accountingService.salesByCompany(ctx.client, ids, yearFrom(fy), yearTo(fy)));
  const byPan = new Map<string, Decimal>();
  for (const c of clients) {
    const pan = panOf(c.gstin);
    const own = sales.get(c.companyId);
    if (pan && own !== undefined) byPan.set(pan, (byPan.get(pan) ?? new Decimal(0)).plus(own));
  }

  const all = clients
    .map((c): PracticeGstAnnualRow => {
      const record = records.get(c.companyId) ?? NOTHING_SAVED;
      const total = byPan.get(panOf(c.gstin) ?? '') ?? null;
      const worked = !c.gstin
        ? { need: 'not_needed' as const, reason: 'no_gstin' as const }
        : c.aatoBand === 'above_5cr'
          ? { need: 'needed' as const, reason: 'turnover_setting' as const }
          : total === null || limit === null || total.lte(0)
          ? { need: 'check' as const, reason: 'no_sales' as const }
          : total.gt(limit)
            ? { need: 'needed' as const, reason: 'sales_over' as const }
            : { need: 'not_needed' as const, reason: 'sales_under' as const };
      const answer = record.need === 'auto' ? worked : { need: record.need === 'required' ? ('needed' as const) : ('not_needed' as const), reason: 'chosen' as const };
      const periods = periodsOf(fy, c.frequency);
      return {
        company: { id: c.companyId, name: c.name, gstin: c.gstin },
        ...answer,
        reconciliation: Boolean(c.gstin) && (c.aatoBand === 'above_5cr' || (total !== null && reconciliationLimit !== null && total.gt(reconciliationLimit))),
        record,
        overdue: answer.need === 'needed' && record.status !== 'filed' && due !== null && due < today,
        returns: { filed: filedPeriods.filter((p) => p.companyId === c.companyId && periods.includes(p.period)).length, total: c.gstin ? periods.length * 2 : 0 },
      };
    })
    .sort((a, b) => urgency(a) - urgency(b));

  const needle = q.search?.toLowerCase();
  const rows = all
    .filter((r) => !needle || r.company.name.toLowerCase().includes(needle) || (r.company.gstin ?? '').toLowerCase().includes(needle))
    .filter((r) => !q.status || FILTERS[q.status](r));
  const start = (q.page - 1) * q.pageSize;
  const count = (f: PracticeGstAnnualFilter): number => all.filter(FILTERS[f]).length;
  const keys = await rbacService.getEffectivePermissions(ctx.userId, 'ca_firm', ctx.firmId);
  return {
    data: rows.slice(start, start + q.pageSize),
    page: q.page,
    pageSize: q.pageSize,
    total: rows.length,
    totalPages: Math.max(1, Math.ceil(rows.length / q.pageSize)),
    fy,
    due,
    limits: { annual: limit, reconciliation: reconciliationLimit },
    can: { edit: keys.includes('gst.edit'), file: keys.includes('gst.edit') && keys.includes('gst.approve') },
    summary: { clients: all.length, toFile: count('to_file'), overdue: count('overdue'), check: count('check'), filed: count('filed'), notNeeded: count('not_needed') },
  };
}
