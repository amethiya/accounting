import {
  PROFIT_VIEW_KEYS,
  type AdjustmentAccount,
  type CompanyGroupBody,
  type CompanyGroupView,
  type CompanyGroupsResponse,
  type FinancialStatementRow,
  type GroupAdjustmentBody,
  type GroupAdjustmentsResponse,
  type GroupCompanyOptionsResponse,
  type GroupReportQuery,
  type GroupReportView,
  type ReportWarning,
  type UpdateCompanyGroupBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { STANDARD_ACCOUNTS, combineSection, debitCreditTotals, figures, type CombinedSection, type SourceRow, type SourceSection } from './consolidation.combine.js';
import * as repo from './consolidation.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import * as accountingReports from '../accounting/accounting.reports.service.js';
import type { AccountingCtx } from '../accounting/accounting.types.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * M25 - group reports. A group is one person's own list; it grants nothing. Every read of a member company goes through
 * the normal admission and needs that company's full-report keys, each time. Nothing here writes to any company's books.
 */
export interface GroupCtx extends AccountingCtx {
  tenancy: TenancyContext;
}

const OPTIONS_PAGE_SIZE = 100;

// ------------------------------------------------------------------ access

const hasAll = (held: readonly string[]): boolean => PROFIT_VIEW_KEYS.every((key) => held.includes(key));

function inCompany<T>(ctx: GroupCtx, companyId: string, fn: (member: AccountingCtx, company: { id: string; name: string }) => Promise<T>): Promise<T | null> {
  return tenancyService.readInCompany(ctx.client, ctx.actor.userId, ctx.tenancy, companyId, PROFIT_VIEW_KEYS, (company) =>
    fn({ client: ctx.client, companyId, actor: ctx.actor }, company),
  );
}

export async function companyOptions(ctx: GroupCtx, search: string | undefined): Promise<GroupCompanyOptionsResponse> {
  const found = await tenancyService.discoverCompanies(ctx.client, ctx.actor.userId, ctx.tenancy, { page: 1, pageSize: OPTIONS_PAGE_SIZE, ...(search ? { search } : {}) });
  const allowed = new Map<string, boolean>();
  const companies: GroupCompanyOptionsResponse['companies'] = [];
  for (const c of found.data) {
    const via = `${c.via.scopeType}:${c.via.scopeId ?? ''}`;
    if (!allowed.has(via)) {
      const held = await rbacService.getEffectivePermissions(ctx.actor.userId, c.via.scopeType, c.via.scopeId);
      allowed.set(via, hasAll(held));
    }
    if (allowed.get(via)) companies.push({ id: c.id, name: c.name });
  }
  return { companies };
}

// ------------------------------------------------------------------ groups

async function toView(ctx: GroupCtx, row: repo.GroupRow): Promise<CompanyGroupView> {
  const companies: CompanyGroupView['companies'] = [];
  for (const id of row.companyIds) companies.push({ id, name: await inCompany(ctx, id, async (_member, company) => company.name) });
  return { id: row.id, name: row.name, version: row.version, companies };
}

export async function listGroups(ctx: GroupCtx): Promise<CompanyGroupsResponse> {
  const groups: CompanyGroupView[] = [];
  for (const row of await repo.listGroups(ctx.client, ctx.actor.userId)) groups.push(await toView(ctx, row));
  return { groups };
}

async function load(ctx: GroupCtx, id: string, lock = false): Promise<repo.GroupRow> {
  const row = await repo.findGroup(ctx.client, ctx.actor.userId, id, lock);
  if (!row) throw new AppError('GROUP_NOT_FOUND');
  return row;
}

async function assertMembers(ctx: GroupCtx, companyIds: string[]): Promise<void> {
  if (new Set(companyIds).size !== companyIds.length) throw new AppError('GROUP_COMPANY_REPEATED');
  const startMonths = new Set<number>();
  for (const id of companyIds) {
    const startMonth = await inCompany(ctx, id, async (member) => (await accountingReports.loadBooks(member)).startMonth);
    if (startMonth === null) throw new AppError('GROUP_COMPANY_FORBIDDEN');
    startMonths.add(startMonth);
  }
  if (startMonths.size > 1) throw new AppError('GROUP_YEAR_DIFFERS');
}

async function uniqueName<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if ((err as { constraint?: string }).constraint === 'company_groups_owner_name_key') {
      throw new AppError('GROUP_NAME_TAKEN', undefined, { fieldIssues: { name: [{ code: 'ALREADY_EXISTS' }] }, cause: err });
    }
    throw err;
  }
}

/** Written to the acting company's trail. The other companies are counted, never named, because this trail has other readers. */
async function audit(ctx: GroupCtx, action: string, id: string, summary: Record<string, string | number>): Promise<void> {
  await recordOn(
    ctx.client,
    { action, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: 'company_group', entityId: id, summary },
    { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId },
  );
}

export async function createGroup(ctx: GroupCtx, body: CompanyGroupBody): Promise<CompanyGroupView> {
  await assertMembers(ctx, body.companyIds);
  const id = await uniqueName(() => repo.insertGroup(ctx.client, ctx.actor.userId, body.name));
  await repo.replaceMembers(ctx.client, id, body.companyIds);
  await audit(ctx, AUDIT_ACTIONS.GROUP_CREATED, id, { companyCount: body.companyIds.length });
  return toView(ctx, await load(ctx, id));
}

export async function updateGroup(ctx: GroupCtx, id: string, body: UpdateCompanyGroupBody): Promise<CompanyGroupView> {
  const current = await load(ctx, id, true);
  if (current.version !== body.expectedVersion) throw new AppError('GROUP_VERSION_CONFLICT', { current: current.version });
  await assertMembers(ctx, body.companyIds);
  await uniqueName(() => repo.renameGroup(ctx.client, ctx.actor.userId, id, body.name));
  await repo.replaceMembers(ctx.client, id, body.companyIds);
  await audit(ctx, AUDIT_ACTIONS.GROUP_UPDATED, id, { companyCount: body.companyIds.length });
  return toView(ctx, await load(ctx, id));
}

export async function deleteGroup(ctx: GroupCtx, id: string): Promise<void> {
  const row = await load(ctx, id, true);
  await repo.deleteGroup(ctx.client, ctx.actor.userId, id);
  await audit(ctx, AUDIT_ACTIONS.GROUP_DELETED, id, { companyCount: row.companyIds.length });
}

// ------------------------------------------------------------- adjustments

const ACCOUNTS: AdjustmentAccount[] = [...STANDARD_ACCOUNTS.values()].map(({ key, name, nature }) => ({ key, name, nature }));

export async function listAdjustments(ctx: GroupCtx, groupId: string): Promise<GroupAdjustmentsResponse> {
  await load(ctx, groupId);
  const rows = await repo.listAdjustments(ctx.client, groupId);
  return {
    accounts: ACCOUNTS,
    adjustments: rows.map((a) => ({ ...a, lines: a.lines.map((l) => ({ ...l, accountName: STANDARD_ACCOUNTS.get(l.accountKey)?.name ?? l.accountKey })) })),
  };
}

export async function addAdjustment(ctx: GroupCtx, groupId: string, body: GroupAdjustmentBody): Promise<GroupAdjustmentsResponse> {
  await load(ctx, groupId, true);
  let debit = new Decimal(0);
  let credit = new Decimal(0);
  for (const l of body.lines) {
    const oneSide = new Decimal(l.debit).isZero() !== new Decimal(l.credit).isZero();
    if (!STANDARD_ACCOUNTS.has(l.accountKey) || !oneSide) throw new AppError('GROUP_ADJUSTMENT_LINE_INVALID');
    debit = debit.plus(l.debit);
    credit = credit.plus(l.credit);
  }
  if (!debit.equals(credit)) throw new AppError('GROUP_ADJUSTMENT_UNBALANCED');
  await repo.insertAdjustment(ctx.client, groupId, body);
  await audit(ctx, AUDIT_ACTIONS.GROUP_ADJUSTMENT_CREATED, groupId, { date: body.date, amount: debit.toFixed(2) });
  return listAdjustments(ctx, groupId);
}

export async function removeAdjustment(ctx: GroupCtx, groupId: string, id: string): Promise<GroupAdjustmentsResponse> {
  await load(ctx, groupId, true);
  if (!(await repo.deleteAdjustment(ctx.client, groupId, id))) throw new AppError('GROUP_ADJUSTMENT_NOT_FOUND');
  await audit(ctx, AUDIT_ACTIONS.GROUP_ADJUSTMENT_DELETED, groupId, {});
  return listAdjustments(ctx, groupId);
}

// ------------------------------------------------------------------ report

type SectionKey = GroupReportView['sections'][number]['key'];

/** One company's statement reduced to groups and computed lines. */
interface CompanyFigures {
  company: { id: string; name: string };
  startMonth: number;
  sections: Partial<Record<SectionKey, SourceSection>>;
  warnings: ReportWarning[];
}

const statementRows = (rows: FinancialStatementRow[], skip?: string): SourceRow[] =>
  rows.flatMap((r) =>
    r.kind === 'ledger' || r.id === skip ? [] : [{ id: r.id, parentId: r.parentId, name: r.name, labelKey: r.labelKey, amount: r.amounts[0] ?? '0' }],
  );

const signed = (b: { amount: string; side: 'dr' | 'cr' }): Decimal => (b.side === 'dr' ? new Decimal(b.amount) : new Decimal(b.amount).negated());

async function companyFigures(member: AccountingCtx, company: { id: string; name: string }, q: GroupReportQuery): Promise<CompanyFigures> {
  const { startMonth } = await accountingReports.loadBooks(member);
  const systemKeyOf = new Map(Object.entries(await mastersService.listSystemGroupIds(member.client, member.companyId)).map(([key, id]) => [id, key]));
  const section = (rows: SourceRow[]): SourceSection => ({ rows, systemKeyOf });
  const base = { company, startMonth };

  if (q.kind === 'profit_and_loss') {
    const r = await accountingReports.profitAndLoss(member, { dateFrom: q.dateFrom, dateTo: q.dateTo, columns: 'total', showZero: false });
    return {
      ...base,
      warnings: r.meta.warnings,
      sections: {
        direct_income: section(statementRows(r.trading.credit)),
        direct_expense: section(statementRows(r.trading.debit)),
        indirect_income: section(statementRows(r.pnl.credit, 'gross-profit')),
        indirect_expense: section(statementRows(r.pnl.debit, 'gross-loss')),
      },
    };
  }
  if (q.kind === 'balance_sheet') {
    const r = await accountingReports.balanceSheet(member, { asOf: q.dateTo, showZero: false });
    return { ...base, warnings: r.meta.warnings, sections: { liabilities: section(statementRows(r.liabilities)), assets: section(statementRows(r.assets)) } };
  }
  const yearStart = accountingReports.financialYearOf(q.dateTo, startMonth).startDate;
  const r = await accountingReports.trialBalance(member, { dateFrom: yearStart, dateTo: q.dateTo, view: 'group', showZero: false });
  const rows: SourceRow[] = r.rows.map((row) => ({
    id: row.id,
    parentId: row.parentId,
    name: row.name,
    labelKey: row.kind === 'stock' ? 'row.openingStock' : undefined,
    amount: signed(row.closing),
  }));
  const { openingDifference, profitLossPriorYears } = r.synthetic;
  if (profitLossPriorYears) rows.push({ id: 'pnl-previous', parentId: null, name: 'Profit & Loss A/c', labelKey: 'row.profitLossPriorYears', amount: signed(profitLossPriorYears) });
  if (openingDifference) rows.push({ id: 'opening-difference', parentId: null, name: 'Difference in opening balances', labelKey: 'row.openingDifference', amount: signed(openingDifference) });
  return { ...base, warnings: r.meta?.warnings ?? [], sections: { accounts: section(rows) } };
}

const SECTIONS: Record<GroupReportQuery['kind'], SectionKey[]> = {
  profit_and_loss: ['direct_income', 'direct_expense', 'indirect_income', 'indirect_expense'],
  balance_sheet: ['liabilities', 'assets'],
  trial_balance: ['accounts'],
};
const DIRECT = new Set(['sales_accounts', 'direct_income', 'purchase_accounts', 'direct_expenses']);

function rootKeyOf(key: string): string {
  const parent = STANDARD_ACCOUNTS.get(key)?.parentKey;
  return parent ? rootKeyOf(parent) : key;
}

/** Which section an account belongs to in this statement, and null when the statement does not show it. */
function sectionOf(kind: GroupReportQuery['kind'], accountKey: string): SectionKey | null {
  const nature = STANDARD_ACCOUNTS.get(accountKey)?.nature;
  if (kind === 'trial_balance') return 'accounts';
  if (kind === 'balance_sheet') return nature === 'asset' ? 'assets' : nature === 'liability' ? 'liabilities' : null;
  if (nature !== 'income' && nature !== 'expense') return null;
  return `${DIRECT.has(rootKeyOf(accountKey)) ? 'direct' : 'indirect'}_${nature}` as SectionKey;
}

const DEBIT_SECTIONS = new Set<SectionKey>(['direct_expense', 'indirect_expense', 'assets', 'accounts']);

export async function report(ctx: GroupCtx, id: string, q: GroupReportQuery): Promise<GroupReportView> {
  const group = await load(ctx, id);
  const members: CompanyFigures[] = [];
  // One after the other: they share this request's connection and its scope.
  for (const companyId of group.companyIds) {
    const f = await inCompany(ctx, companyId, (member, company) => companyFigures(member, company, q));
    if (!f) throw new AppError('GROUP_COMPANY_FORBIDDEN');
    members.push(f);
  }
  const startMonth = members[0]!.startMonth;
  if (members.some((m) => m.startMonth !== startMonth)) throw new AppError('GROUP_YEAR_DIFFERS');

  const from = q.kind === 'profit_and_loss' ? q.dateFrom : accountingReports.financialYearOf(q.dateTo, startMonth).startDate;
  const entries = await repo.listAdjustments(ctx.client, id, { from, to: q.dateTo });
  const bySection = new Map<SectionKey, Map<string, Decimal>>();
  let profitEffect = new Decimal(0);
  for (const line of entries.flatMap((e) => e.lines)) {
    const debitNet = new Decimal(line.debit).minus(line.credit);
    const key = sectionOf(q.kind, line.accountKey);
    if (key === null) {
      profitEffect = profitEffect.minus(debitNet);
      continue;
    }
    const map = bySection.get(key) ?? new Map<string, Decimal>();
    bySection.set(key, map);
    map.set(line.accountKey, (map.get(line.accountKey) ?? new Decimal(0)).plus(DEBIT_SECTIONS.has(key) ? debitNet : debitNet.negated()));
  }

  const combined = new Map<SectionKey, CombinedSection>(
    SECTIONS[q.kind].map((key) => [key, combineSection(members.map((m) => m.sections[key] ?? { rows: [], systemKeyOf: new Map() }), bySection.get(key) ?? new Map())]),
  );
  // On a balance sheet, income and expense adjustments show as part of this year's profit.
  if (q.kind === 'balance_sheet' && !profitEffect.isZero()) addProfitEffect(combined.get('liabilities')!, profitEffect);

  const results: GroupReportView['results'] = [];
  let balanced = true;
  if (q.kind === 'profit_and_loss') {
    const [di, de, ii, ie] = SECTIONS.profit_and_loss.map((key) => combined.get(key)!) as [CombinedSection, CombinedSection, CombinedSection, CombinedSection];
    const zero = members.map(() => new Decimal(0));
    const minus = (a: CombinedSection, b: CombinedSection, start: { amounts: Decimal[]; adjustment: Decimal }) => ({
      amounts: start.amounts.map((v, i) => v.plus(a.amounts[i]!).minus(b.amounts[i]!)),
      adjustment: start.adjustment.plus(a.adjustment).minus(b.adjustment),
    });
    const gross = minus(di, de, { amounts: zero, adjustment: new Decimal(0) });
    const net = minus(ii, ie, gross);
    results.push({ key: 'gross_profit', ...figures(gross.amounts, gross.adjustment) }, { key: 'net_profit', ...figures(net.amounts, net.adjustment) });
  } else if (q.kind === 'trial_balance') {
    const { debit, credit } = debitCreditTotals(combined.get('accounts')!);
    results.push({ key: 'total_debit', ...debit }, { key: 'total_credit', ...credit });
    balanced = debit.total === credit.total && debit.amounts.every((v, i) => v === credit.amounts[i]);
  } else {
    const [l, a] = [combined.get('liabilities')!, combined.get('assets')!];
    balanced = l.adjustment.equals(a.adjustment) && l.amounts.every((v, i) => v.equals(a.amounts[i]!));
  }

  return {
    group: { id: group.id, name: group.name },
    kind: q.kind,
    dateFrom: from,
    dateTo: q.dateTo,
    companies: members.map((m) => m.company),
    sections: SECTIONS[q.kind].map((key) => {
      const c = combined.get(key)!;
      return { key, rows: c.rows, total: figures(c.amounts, c.adjustment) };
    }),
    results,
    balanced,
    adjustmentCount: entries.length,
    warnings: members.flatMap((m) => m.warnings.map((w) => ({ companyName: m.company.name, code: w.code, ...(w.params ? { params: w.params } : {}) }))),
  };
}

const PROFIT_ROWS = [
  { key: 'pnl-account', name: 'Profit & Loss A/c', labelKey: 'row.profitLossAccount', depth: 0 },
  { key: 'pnl-current', name: 'Current period', labelKey: 'row.profitLossCurrentPeriod', depth: 1 },
];

function addProfitEffect(section: CombinedSection, effect: Decimal): void {
  for (const p of PROFIT_ROWS) {
    const at = section.rows.findIndex((r) => r.key === p.key);
    if (at >= 0) {
      const row = section.rows[at]!;
      section.rows[at] = { ...row, adjustment: effect.plus(row.adjustment).toFixed(2), total: effect.plus(row.total).toFixed(2) };
    } else {
      section.rows.push({ ...p, ...figures(section.amounts.map(() => new Decimal(0)), effect) });
    }
  }
  section.adjustment = section.adjustment.plus(effect);
}
