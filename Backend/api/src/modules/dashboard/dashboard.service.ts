import type {
  BusinessSummaryQuery,
  BusinessSummaryView,
  BusinessTrendsQuery,
  BusinessTrendsView,
  DashboardPeriodView,
  OutstandingPartyResponse,
  OutstandingSide,
  SignedAmount,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { canSeeTile } from './dashboard.access.js';
import { monthsEndingAt, resolvePeriod, todayInKolkata } from './dashboard.period.js';
import type { DashboardCaller, DashboardCtx } from './dashboard.types.js';
import * as accountingReports from '../accounting/accounting.reports.service.js';
import * as expensesReports from '../expenses/expenses.reports.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as purchaseReports from '../purchase/purchase.reports.service.js';
import * as outstandingService from '../reports/reports.outstanding.service.js';
import * as salesReports from '../sales/sales.reports.service.js';

/**
 * T-2701 - the business dashboard. Owns no tables: every figure comes from the same service function the
 * matching report uses, so a tile always equals the report it drills into (D1). A tile the caller may not see
 * is `null` and its source service is never called (D2). Money is `decimal.js` end to end. No cache (D9).
 */

const ZERO = new Decimal(0);
const BALANCE_PAGE = 200;

const sales = (ctx: DashboardCtx) => ({ client: ctx.client, companyId: ctx.companyId });
const acct = (ctx: DashboardCtx) => ({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor });

const money = (v: Decimal): string => v.toFixed(2);

/** `(current - previous) / |previous| x 100`, one decimal; null when the previous figure is 0 (D5). */
export function changePct(current: Decimal, previous: Decimal): string | null {
  if (previous.isZero()) return null;
  return current.minus(previous).div(previous.abs()).times(100).toFixed(1);
}

async function startMonthOf(ctx: DashboardCtx): Promise<number> {
  return (await accountingReports.getSettingsView(acct(ctx))).financialYearStartMonth;
}

// ---------------------------------------------------------------- figures

const range = (from: string, to: string) => ({ dateFrom: from, dateTo: to, page: 1, pageSize: 1, includeVoided: false });

async function netFigure(
  gross: (from: string, to: string) => Promise<string>,
  returns: (from: string, to: string) => Promise<string>,
  p: DashboardPeriodView,
) {
  const [g, r, pg, pr] = await Promise.all([gross(p.from, p.to), returns(p.from, p.to), gross(p.previousFrom, p.previousTo), returns(p.previousFrom, p.previousTo)]);
  const net = new Decimal(g).minus(r);
  const previousNet = new Decimal(pg).minus(pr);
  return { gross: money(new Decimal(g)), returns: money(new Decimal(r)), net: money(net), previousNet: money(previousNet), changePct: changePct(net, previousNet) };
}

async function salesFigure(ctx: DashboardCtx, p: DashboardPeriodView) {
  return netFigure(
    async (f, t) => (await salesReports.salesRegister(sales(ctx), { ...range(f, t), groupBy: 'none' })).totals.taxable,
    async (f, t) => (await salesReports.salesReturnsRegister(sales(ctx), range(f, t))).totals.taxable,
    p,
  );
}

async function purchasesFigure(ctx: DashboardCtx, p: DashboardPeriodView) {
  return netFigure(
    async (f, t) => (await purchaseReports.purchaseRegister(sales(ctx), { ...range(f, t), groupBy: 'none' })).totals.taxable,
    async (f, t) => (await purchaseReports.purchaseReturnsRegister(sales(ctx), range(f, t))).totals.taxable,
    p,
  );
}

async function expensesFigure(ctx: DashboardCtx, p: DashboardPeriodView) {
  const total = async (f: string, t: string): Promise<Decimal> =>
    new Decimal((await expensesReports.expenseRegister(sales(ctx), { ...range(f, t), groupBy: 'none' })).totals.taxable);
  const [current, previous] = await Promise.all([total(p.from, p.to), total(p.previousFrom, p.previousTo)]);
  return { total: money(current), previousTotal: money(previous), changePct: changePct(current, previous) };
}

const signed = (d: Decimal): SignedAmount => ({ amount: d.abs().toFixed(2), side: d.isNegative() ? 'cr' : 'dr' });

/** Signed (Dr positive) sum of the non-zero ledgers under a system group, and how many there were (D6). */
async function groupBalance(ctx: DashboardCtx, groupId: string | undefined, asOf: string): Promise<{ sum: Decimal; count: number }> {
  if (!groupId) return { sum: ZERO, count: 0 };
  let sum = ZERO;
  let count = 0;
  for (let page = 1; ; page += 1) {
    const res = await accountingReports.ledgerBalances(acct(ctx), { asOf, groupId, nonZeroOnly: true, page, pageSize: BALANCE_PAGE });
    for (const row of res.data) {
      const amt = new Decimal(row.balance.amount);
      sum = sum.plus(row.balance.side === 'cr' ? amt.neg() : amt);
      count += 1;
    }
    if (page >= res.totalPages) break;
  }
  return { sum, count };
}

export async function cashBankFigure(ctx: DashboardCtx, asOf: string) {
  const ids = await mastersService.listSystemGroupIds(ctx.client, ctx.companyId);
  const [cash, bank] = await Promise.all([groupBalance(ctx, ids['cash_in_hand'], asOf), groupBalance(ctx, ids['bank_accounts'], asOf)]);
  return { cash: signed(cash.sum), bank: signed(bank.sum), total: signed(cash.sum.plus(bank.sum)), ledgerCount: cash.count + bank.count };
}

async function outstandingFigure(ctx: DashboardCtx, side: OutstandingSide, asOf: string) {
  const res = await outstandingService.outstanding(ctx, side, { asOf, view: 'party', basis: 'due_date', overdueOnly: false, page: 1, pageSize: 1 });
  const t = (res as OutstandingPartyResponse).totals;
  return {
    openTotal: t.openTotal,
    notDue: t.notDue,
    overdue: money(new Decimal(t.openTotal).minus(t.notDue)),
    buckets: t.buckets,
    onAccount: t.onAccount,
    netOutstanding: t.netOutstanding,
    partyCount: t.partyCount,
    asOf,
  };
}

// ---------------------------------------------------------------- summary

export async function businessSummary(ctx: DashboardCtx, caller: DashboardCaller, q: BusinessSummaryQuery): Promise<BusinessSummaryView> {
  const period = resolvePeriod(q.period, todayInKolkata(), await startMonthOf(ctx));
  const show = (tile: Parameters<typeof canSeeTile>[1]): boolean => canSeeTile(caller, tile);
  const none = Promise.resolve(null);
  const [salesF, purchasesF, expensesF, cashBankF, receivablesF, payablesF] = await Promise.all([
    show('sales') ? salesFigure(ctx, period) : none,
    show('purchases') ? purchasesFigure(ctx, period) : none,
    show('expenses') ? expensesFigure(ctx, period) : none,
    show('cashBank') ? cashBankFigure(ctx, period.to) : none,
    show('receivables') ? outstandingFigure(ctx, 'receivable', period.to) : none,
    show('payables') ? outstandingFigure(ctx, 'payable', period.to) : none,
  ]);
  return {
    period,
    sales: salesF,
    purchases: purchasesF,
    expenses: expensesF,
    cashBank: cashBankF,
    receivables: receivablesF,
    payables: payablesF,
    generatedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------- trends

/** One value per month, `"0.00"` where the register has no group for that month (D8). */
function seriesOf(months: string[], groups: { key: string; totals: { taxable: string } }[]): string[] {
  const byMonth = new Map(groups.map((g) => [g.key, new Decimal(g.totals.taxable)]));
  return months.map((m) => money(byMonth.get(m) ?? ZERO));
}

export async function businessTrends(ctx: DashboardCtx, caller: DashboardCaller, q: BusinessTrendsQuery): Promise<BusinessTrendsView> {
  const today = todayInKolkata();
  const months = monthsEndingAt(today, q.months);
  const query = { dateFrom: `${months[0]}-01`, dateTo: today, page: 1, pageSize: 1, includeVoided: false, groupBy: 'month' as const };
  const [salesS, purchasesS, expensesS] = await Promise.all([
    canSeeTile(caller, 'trendSales') ? salesReports.salesRegister(sales(ctx), query).then((r) => seriesOf(months, r.groups)) : null,
    canSeeTile(caller, 'trendPurchases') ? purchaseReports.purchaseRegister(sales(ctx), query).then((r) => seriesOf(months, r.groups)) : null,
    canSeeTile(caller, 'trendExpenses') ? expensesReports.expenseRegister(sales(ctx), query).then((r) => seriesOf(months, r.groups)) : null,
  ]);
  return { months, sales: salesS, purchases: purchasesS, expenses: expensesS, basis: 'gross_taxable', generatedAt: new Date().toISOString() };
}
