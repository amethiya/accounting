import {
  CHART_ROW_OTHERS,
  CHART_ROW_OVERDUE,
  CHART_ROW_UNASSIGNED,
  DASHBOARD_CHART_MONTHS,
  DASHBOARD_CHART_TOP,
  DASHBOARD_CHART_WEEKS,
  type BusinessChartKey,
  type DashboardChart,
  type DashboardChartView,
  type DashboardPeriodKey,
  type DashboardPeriodView,
  type DueDatesResponse,
  type OutstandingBillResponse,
  type PracticeChartKey,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';

import { canSeeReports } from './dashboard.access.js';
import { addDays, addMonths, fyStartOf, monthsEndingAt, resolvePeriod, todayInKolkata } from './dashboard.period.js';
import type { DashboardCaller, DashboardCtx } from './dashboard.types.js';
import type { TenancyContext } from '../../common/context.js';
import * as accountingReports from '../accounting/accounting.reports.service.js';
import * as bankingDocuments from '../banking/banking.documents.service.js';
import * as cashPlanService from '../cash-plan/cash-plan.service.js';
import * as expensesReports from '../expenses/expenses.reports.service.js';
import * as gstPractice from '../gst/gst.practice.service.js';
import * as inventoryStock from '../inventory/inventory.stock.service.js';
import * as purchaseReports from '../purchase/purchase.reports.service.js';
import * as outstandingService from '../reports/reports.outstanding.service.js';
import * as reviewQueue from '../review/review.queue.service.js';
import * as salesReports from '../sales/sales.reports.service.js';
import * as settingsService from '../settings/settings.service.js';
import * as tasksService from '../tasks/tasks.service.js';

/**
 * T-2731 - the dashboard charts. As with the tiles, no figure is worked out here: each comes from the module that owns it,
 * the same function its report uses where there is one. To add a chart: a key in `packages/shared/src/dashboard/charts.ts`,
 * one loader in the list below, one line in the web list. A loader returns `null` for "not for this person or company".
 */

type ChartBody = Omit<DashboardChart, 'key' | 'generatedAt'>;
type Row = DashboardChart['rows'][number];

const ZERO = new Decimal(0);
/** Every row of a list the module pages: these lists are cut to the top few here, after sorting. */
const ALL = { page: 1, pageSize: 100_000 };
const money = (v: Decimal.Value): string => new Decimal(v).toFixed(2);
const sum = (values: string[]): Decimal => values.reduce((t, v) => t.plus(v), ZERO);
const row = (id: string, name: string | null, values: Row['values']): Row => ({ id, name, values });

/** The largest rows, with the rest added up in one "others" row. `rows` must be sorted, one value each. */
function topWithOthers(rows: Row[], limit: number): Row[] {
  if (rows.length <= limit + 1) return rows;
  const rest = rows.slice(limit).map((r) => r.values[0] ?? '0');
  return [...rows.slice(0, limit), row(CHART_ROW_OTHERS, null, [money(sum(rest))])];
}

// ---------------------------------------------------------------- one company's books

interface BusinessInput {
  ctx: DashboardCtx;
  caller: DashboardCaller;
  period: DashboardPeriodView;
  today: string;
  /** Start of the financial year the chosen period ends in. */
  fyStart: string;
}

const books = (i: BusinessInput) => ({ client: i.ctx.client, companyId: i.ctx.companyId, actor: i.ctx.actor });
const range = (p: { from: string; to: string }) => ({ dateFrom: p.from, dateTo: p.to });
const byMonth = (from: string, to: string) => ({ dateFrom: from, dateTo: to, page: 1, pageSize: 1, includeVoided: false, groupBy: 'month' as const });

/** The last twelve months, ending with this one. */
function lastMonths(i: BusinessInput) {
  const months = monthsEndingAt(i.today, DASHBOARD_CHART_MONTHS);
  return { months, from: `${months[0]}-01`, to: i.today };
}

const BUSINESS_CHARTS: Record<BusinessChartKey, (i: BusinessInput) => Promise<ChartBody | null>> = {
  /** Invoice value before GST for each month of the financial year, beside the same month a year before. */
  async salesVsLastYear(i) {
    if (!canSeeReports(i.caller, 'sales_register')) return null;
    const lastFyStart = addMonths(i.fyStart, -12);
    const monthly = async (from: string, to: string) =>
      new Map((await salesReports.salesRegister(books(i), byMonth(from, to))).groups.map((g) => [g.key, g.totals.taxable]));
    const [current, previous] = [await monthly(i.fyStart, addDays(addMonths(i.fyStart, 12), -1)), await monthly(lastFyStart, addDays(i.fyStart, -1))];
    const lastMonth = i.period.to.slice(0, 7);
    const rows = Array.from({ length: 12 }, (_, n) => {
      const month = addMonths(i.fyStart, n).slice(0, 7);
      return row(month, null, [month > lastMonth ? null : money(current.get(month) ?? 0), money(previous.get(addMonths(lastFyStart, n).slice(0, 7)) ?? 0)]);
    });
    return { unit: 'money', axis: 'month', series: ['thisYear', 'lastYear'], rows, from: i.fyStart, to: i.period.to };
  },

  /** Income, costs and what is left, month by month: the profit and loss report's own columns. */
  async profitByMonth(i) {
    if (!canSeeReports(i.caller, 'profit_and_loss')) return null;
    const from = i.fyStart;
    const to = i.period.to;
    const pnl = await accountingReports.profitAndLoss(books(i), { dateFrom: from, dateTo: to, columns: 'monthly', showZero: false });
    const rows = pnl.columns.slice(0, -1).map((c, n) => {
      const profit = new Decimal(pnl.netProfit[n] ?? 0);
      // Closing stock and the gross profit carried down sit on the income side of the report but are not income.
      const income = new Decimal(pnl.trading.creditTotal[n] ?? 0)
        .minus(pnl.stock.closing[n] ?? 0)
        .plus(pnl.pnl.creditTotal[n] ?? 0)
        .minus(Decimal.max(pnl.grossProfit[n] ?? 0, 0));
      return row(c.key, null, [money(income), money(income.minus(profit)), money(profit)]);
    });
    return { unit: 'money', axis: 'month', series: ['income', 'costs', 'profit'], rows, from, to };
  },

  /** What came into and went out of cash and bank. Moving money between the company's own accounts is neither. */
  async moneyInOut(i) {
    if (!canSeeReports(i.caller, 'cash_book', 'ledger_balances')) return null;
    const { months, from, to } = lastMonths(i);
    const found = await accountingReports.moneyInOutByMonth(books(i), { dateFrom: from, dateTo: to });
    const rows = months.map((m) => row(m, null, [money(found.get(m)?.moneyIn ?? 0), money(found.get(m)?.moneyOut ?? 0)]));
    return { unit: 'money', axis: 'month', series: ['moneyIn', 'moneyOut'], rows, from, to };
  },

  /** Unpaid invoices and bills by the week they fall due, after everything already late. */
  async moneyDue(i) {
    const sides = [
      ...(canSeeReports(i.caller, 'receivables') ? [{ series: 'toReceive', side: 'receivable' as const }] : []),
      ...(canSeeReports(i.caller, 'payables') ? [{ series: 'toPay', side: 'payable' as const }] : []),
    ];
    if (sides.length === 0) return null;
    const to = addDays(i.today, DASHBOARD_CHART_WEEKS * 7 - 1);
    const due: DueDatesResponse[] = [];
    for (const s of sides) due.push(await outstandingService.dueDates(i.ctx, { side: s.side, from: i.today, to, includeOverdue: true }));
    const week = (start: string) => {
      const end = addDays(start, 6);
      return due.map((d) => money(sum(d.days.filter((x) => x.date >= start && x.date <= end).map((x) => x.total))));
    };
    const starts = Array.from({ length: DASHBOARD_CHART_WEEKS }, (_, n) => addDays(i.today, n * 7));
    const rows = [row(CHART_ROW_OVERDUE, null, due.map((d) => money(d.overdue.total))), ...starts.map((s) => row(s, null, week(s)))];
    return { unit: 'money', axis: 'week', series: sides.map((s) => s.series), rows, from: i.today, to };
  },

  /** The lowest balance in each week of the 90-day cash plan, beside the limit the company set, if any. */
  async cashPlan(i) {
    const { permissions } = i.caller;
    const { via } = i.ctx;
    if (!via || !permissions.has('banking.view')) return null;
    const plan = await cashPlanService.plan({ ...i.ctx, via, permissions });
    const limit = plan.settings.minBalance;
    const hasLimit = new Decimal(limit).gt(0);
    const rows = plan.weeks.map((w) => {
      const balances = plan.days.filter((d) => d.date >= w.from && d.date <= w.to).map((d) => d.balance);
      return row(w.from, null, [money(Decimal.min(...balances)), ...(hasLimit ? [money(limit)] : [])]);
    });
    return { unit: 'money', axis: 'week', series: hasLimit ? ['lowestBalance', 'limit'] : ['lowestBalance'], rows, from: plan.today, to: plan.until };
  },

  /** The customers who bought most in the period, beside what the same customers bought in the period before. */
  async topCustomers(i) {
    if (!canSeeReports(i.caller, 'customer_summary')) return null;
    const p = i.period;
    const top = (await salesReports.customerSummary(books(i), { ...range(p), page: 1, pageSize: DASHBOARD_CHART_TOP, sort: 'netTotal' })).data;
    const before = await salesReports.customerNetTotals(books(i), { dateFrom: p.previousFrom, dateTo: p.previousTo, customerIds: top.map((c) => c.customerId) });
    const rows = top.map((c) => row(c.customerId, c.name, [c.netTotal, before.get(c.customerId) ?? '0.00']));
    return { unit: 'money', axis: 'name', series: ['current', 'previous'], rows, from: p.from, to: p.to };
  },

  /** The customers with the most money past its due date today. */
  async slowPayers(i) {
    if (!canSeeReports(i.caller, 'receivables')) return null;
    const res = await outstandingService.outstanding(i.ctx, 'receivable', { asOf: i.today, view: 'bill', basis: 'due_date', overdueOnly: true, ...ALL });
    const parties = new Map<string, { name: string; amount: Decimal }>();
    for (const bill of (res as OutstandingBillResponse).data) {
      const party = parties.get(bill.partyId) ?? { name: bill.partyName, amount: ZERO };
      parties.set(bill.partyId, { ...party, amount: party.amount.plus(bill.balance) });
    }
    const rows = [...parties]
      .filter(([, p]) => p.amount.isPositive() && !p.amount.isZero())
      .sort(([, a], [, b]) => b.amount.comparedTo(a.amount) || a.name.localeCompare(b.name))
      .slice(0, DASHBOARD_CHART_TOP)
      .map(([id, p]) => row(id, p.name, [money(p.amount)]));
    return { unit: 'money', axis: 'name', series: ['overdue'], rows, from: i.today, to: i.today };
  },

  /** GST charged on invoices and GST paid on bills and expenses. The GST return works out what is actually payable. */
  async gstByMonth(i) {
    const { months, from, to } = lastMonths(i);
    const q = byMonth(from, to);
    const taxOf = (groups: { key: string; totals: { cgst: string; sgst: string; igst: string } }[]) =>
      new Map(groups.map((g) => [g.key, sum([g.totals.cgst, g.totals.sgst, g.totals.igst])]));
    const parts: { series: string; tax: Map<string, Decimal>[] }[] = [];
    if (canSeeReports(i.caller, 'sales_register')) parts.push({ series: 'charged', tax: [taxOf((await salesReports.salesRegister(books(i), q)).groups)] });
    // Half of what was paid would mislead, so this series needs both registers.
    if (canSeeReports(i.caller, 'purchase_register', 'expense_register')) {
      const bills = taxOf((await purchaseReports.purchaseRegister(books(i), q)).groups);
      parts.push({ series: 'paid', tax: [bills, taxOf((await expensesReports.expenseRegister(books(i), q)).groups)] });
    }
    if (parts.length === 0) return null;
    const rows = months.map((m) => row(m, null, parts.map((p) => money(p.tax.reduce((t, x) => t.plus(x.get(m) ?? 0), ZERO)))));
    return { unit: 'money', axis: 'month', series: parts.map((p) => p.series), rows, from, to };
  },

  /** Invoice value before GST by the state the goods or services went to. */
  async salesByState(i) {
    if (!canSeeReports(i.caller, 'sales_register')) return null;
    const states = await salesReports.salesByState(books(i), range(i.period));
    return {
      unit: 'money',
      axis: 'code',
      series: ['sales'],
      rows: topWithOthers(states.map((s) => row(s.stateCode, null, [s.taxable])), DASHBOARD_CHART_TOP + 1),
      from: i.period.from,
      to: i.period.to,
    };
  },

  /** Money received from customers by cash, UPI, bank transfer and so on. */
  async paymentModes(i) {
    if (!canSeeReports(i.caller, 'cheque_register')) return null;
    const modes = await bankingDocuments.receiptsByInstrument(i.ctx, range(i.period));
    return { unit: 'money', axis: 'code', series: ['received'], rows: modes.map((m) => row(m.instrument, null, [money(m.amount)])), from: i.period.from, to: i.period.to };
  },

  /** The items the most money is tied up in today, at the stock valuation report's own values. */
  async stockValue(i) {
    if (!canSeeReports(i.caller, 'stock_valuation')) return null;
    if (!(await settingsService.isFeatureEnabled(i.ctx.client, i.ctx.companyId, 'inventory'))) return null;
    const report = await inventoryStock.stockValuationReport(books(i), { asOf: i.today, ...ALL });
    const rows = report.rows
      .filter((r) => new Decimal(r.value).gt(0))
      .sort((a, b) => new Decimal(b.value).comparedTo(a.value))
      .map((r) => row(r.itemId, r.itemName, [r.value]));
    return { unit: 'money', axis: 'name', series: ['value'], rows: topWithOthers(rows, DASHBOARD_CHART_TOP), from: report.asOf, to: report.asOf };
  },
};

const viewOf = (key: DashboardChart['key'], body: ChartBody | null): DashboardChartView => ({
  chart: body && { key, ...body, generatedAt: new Date().toISOString() },
});

export async function businessChart(ctx: DashboardCtx, caller: DashboardCaller, key: BusinessChartKey, periodKey: DashboardPeriodKey): Promise<DashboardChartView> {
  const today = todayInKolkata();
  const startMonth = (await accountingReports.getSettingsView({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor })).financialYearStartMonth;
  const period = resolvePeriod(periodKey, today, startMonth);
  return viewOf(key, await BUSINESS_CHARTS[key]({ ctx, caller, period, today, fyStart: fyStartOf(period.to, startMonth) }));
}

// ---------------------------------------------------------------- an accounting firm's own work

export interface PracticeInput {
  client: PoolClient;
  userId: string;
  tenancy: TenancyContext;
}

const RECENT_DAYS = 90;
const APPROVED_MONTHS = 6;
const PEOPLE_MAX = 8;
const count = (n: number): string => String(n);

/** `null` without `tasks.view`. */
async function tasksCtx(input: PracticeInput) {
  const ctx = await tasksService.buildCtx(input);
  return ctx.permissions.has('tasks.view') ? ctx : null;
}

const PRACTICE_CHARTS: Record<PracticeChartKey, (input: PracticeInput, today: string) => Promise<ChartBody | null>> = {
  /** How far each GST return is across clients, for the return being filed now. */
  async returnsProgress(input) {
    const clients = await gstPractice.board(gstPractice.buildCtx(input));
    const rows = (['gstr1', 'gstr3b'] as const).map((type) => {
      const cells = clients.flatMap((c) => c[type] ?? []);
      const n = (test: (c: (typeof cells)[number]) => boolean) => count(cells.filter(test).length);
      return row(type, null, [
        n((c) => c.status === 'filed'),
        n((c) => c.status === 'prepared' && !c.overdue),
        n((c) => c.status === 'open' && !c.overdue),
        n((c) => c.status !== 'filed' && c.overdue),
      ]);
    });
    const period = clients[0]?.period ?? '';
    return { unit: 'count', axis: 'code', series: ['filed', 'prepared', 'notStarted', 'late'], rows, from: period, to: period };
  },

  async workDue(input, today) {
    const ctx = await tasksCtx(input);
    if (!ctx) return null;
    const weeks = await tasksService.openByWeek(ctx, DASHBOARD_CHART_WEEKS);
    const rows = Array.from({ length: DASHBOARD_CHART_WEEKS }, (_, n) => row(addDays(today, n * 7), null, [count(weeks.get(n) ?? 0)]));
    return {
      unit: 'count',
      axis: 'week',
      series: ['tasks'],
      rows: [row(CHART_ROW_OVERDUE, null, [count(weeks.get(-1) ?? 0)]), ...rows],
      from: today,
      to: addDays(today, DASHBOARD_CHART_WEEKS * 7 - 1),
    };
  },

  async workByPerson(input, today) {
    const ctx = await tasksCtx(input);
    const people = ctx && (await tasksService.openByPerson(ctx));
    if (!people) return null;
    const rows = people.slice(0, PEOPLE_MAX).map((p) => row(p.id ?? CHART_ROW_UNASSIGNED, p.name, [count(p.onTime), count(p.late)]));
    return { unit: 'count', axis: 'name', series: ['onTime', 'late'], rows, from: today, to: today };
  },

  async documentsApproved(input, today) {
    const months = monthsEndingAt(today, APPROVED_MONTHS);
    const from = `${months[0]}-01`;
    const done = await reviewQueue.approvedByMonth(await reviewQueue.buildQueueCtx(input), from);
    return { unit: 'count', axis: 'month', series: ['approved'], rows: months.map((m) => row(m, null, [count(done.get(m) ?? 0)])), from, to: today };
  },

  async busiestClients(input, today) {
    const from = addDays(today, 1 - RECENT_DAYS);
    const clients = await reviewQueue.submittedByClient(await reviewQueue.buildQueueCtx(input), from, DASHBOARD_CHART_TOP);
    return { unit: 'count', axis: 'name', series: ['documents'], rows: clients.map((c) => row(c.id, c.name, [count(c.count)])), from, to: today };
  },
};

export async function practiceChart(input: PracticeInput, key: PracticeChartKey): Promise<DashboardChartView> {
  return viewOf(key, await PRACTICE_CHARTS[key](input, todayInKolkata()));
}
