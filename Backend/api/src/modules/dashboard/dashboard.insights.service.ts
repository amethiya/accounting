import type { BusinessAlertsView, BusinessTopQuery, BusinessTopView, OutstandingBillResponse, OutstandingSide } from '@books/shared';
import { Decimal } from 'decimal.js';

import { canSeeTile } from './dashboard.access.js';
import { addDays, resolvePeriod, todayInKolkata } from './dashboard.period.js';
import type { DashboardCaller, DashboardCtx } from './dashboard.types.js';
import { AppError } from '../../common/errors.js';
import * as accountingReports from '../accounting/accounting.reports.service.js';
import * as bankingReconciliation from '../banking/banking.reconciliation.service.js';
import * as expensesReports from '../expenses/expenses.reports.service.js';
import * as inventoryStock from '../inventory/inventory.stock.service.js';
import * as purchaseReports from '../purchase/purchase.reports.service.js';
import * as outstandingService from '../reports/reports.outstanding.service.js';
import * as salesReports from '../sales/sales.reports.service.js';
import * as statementReview from '../statement/statement.review.service.js';

/**
 * T-2702 - dashboard top lists and alerts. Owns no tables: every figure comes from the owning module's service, the
 * same function the matching report or screen uses (D1, D2). A section the caller may not see is `null` and its
 * source service is never called (D6). Money is `decimal.js` end to end (D5).
 */

const ZERO = new Decimal(0);
const WEEK_DAYS = 7;

const reportCtx = (ctx: DashboardCtx) => ({ client: ctx.client, companyId: ctx.companyId });
const acct = (ctx: DashboardCtx) => ({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor });
const money = (v: Decimal): string => v.toFixed(2);

/** `total - sum(listed)`, never negative-looking noise: a plain decimal subtraction. */
function others(total: string, listed: string[]): string {
  return money(listed.reduce((rest, v) => rest.minus(v), new Decimal(total)));
}

// ---------------------------------------------------------------- top lists (D1)

export async function businessTop(ctx: DashboardCtx, caller: DashboardCaller, q: BusinessTopQuery): Promise<BusinessTopView> {
  const startMonth = (await accountingReports.getSettingsView(acct(ctx))).financialYearStartMonth;
  const period = resolvePeriod(q.period, todayInKolkata(), startMonth);
  const range = { dateFrom: period.from, dateTo: period.to, page: 1, pageSize: q.limit };
  const c = reportCtx(ctx);
  const show = (tile: Parameters<typeof canSeeTile>[1]): boolean => canSeeTile(caller, tile);

  const [customers, items, suppliers, expenseCategories] = await Promise.all([
    show('topCustomers')
      ? salesReports.customerSummary(c, { ...range, sort: 'netTotal' }).then((r) => ({
          rows: r.data.map((d) => ({ id: d.customerId, name: d.name, netTotal: d.netTotal, invoiceCount: d.invoiceCount })),
          othersNetTotal: others(r.totals.netTotal, r.data.map((d) => d.netTotal)),
        }))
      : null,
    show('topItems')
      ? salesReports.itemWiseSales(c, { ...range, sort: 'netTaxable' }).then((r) => ({
          rows: r.data.map((d) => ({ id: d.itemId, name: d.itemName, netTaxable: d.netTaxable, netQty: d.netQty, unit: d.unit })),
        }))
      : null,
    show('topSuppliers')
      ? purchaseReports.supplierSummary(c, { ...range, sort: 'netTotal' }).then((r) => ({
          rows: r.data.map((d) => ({ id: d.supplierId, name: d.name, netTotal: d.netTotal, billCount: d.billCount })),
          othersNetTotal: others(r.totals.netTotal, r.data.map((d) => d.netTotal)),
        }))
      : null,
    show('expenseCategories')
      ? expensesReports.expenseCategorySummary(c, { ...range, sort: 'total' }).then((r) => ({
          rows: r.data.map((d) => ({ id: d.categoryId, name: d.name, total: d.total })),
          othersTotal: others(r.totals.total, r.data.map((d) => d.total)),
        }))
      : null,
  ]);
  return { period, customers, items, suppliers, expenseCategories, generatedAt: new Date().toISOString() };
}

// ---------------------------------------------------------------- alerts (D2)

/** Overdue bills: the amount is the outstanding report's `total - notDue` (so it equals the report), the count the due-dates overdue block. */
export async function overdueFigure(ctx: DashboardCtx, side: OutstandingSide, today: string) {
  const [bills, due] = await Promise.all([
    outstandingService.outstanding(ctx, side, { asOf: today, view: 'bill', basis: 'due_date', overdueOnly: false, page: 1, pageSize: 1 }),
    outstandingService.dueDates(ctx, { side, from: today, to: today, includeOverdue: true }),
  ]);
  const t = (bills as OutstandingBillResponse).totals;
  return { count: due.overdue.count, amount: money(new Decimal(t.total).minus(t.notDue)) };
}

/** Bills falling due from today to today + 6 (the overdue block is not included). */
async function dueThisWeekFigure(ctx: DashboardCtx, side: OutstandingSide, today: string) {
  const res = await outstandingService.dueDates(ctx, { side, from: today, to: addDays(today, WEEK_DAYS - 1), includeOverdue: false });
  let n = 0;
  let amount = ZERO;
  for (const day of res.days) {
    n += day.items.length;
    amount = amount.plus(day.total);
  }
  return { count: n, amount: money(amount) };
}

export async function lowStockFigure(ctx: DashboardCtx) {
  const s = await inventoryStock.inventorySummary({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor });
  return s.inventoryEnabled ? { count: s.lowStockCount } : null;
}

async function unreconciledFigure(ctx: DashboardCtx, caller: DashboardCaller) {
  if (!ctx.via) throw new AppError('TENANCY_SCOPE_REQUIRED');
  const { items } = await bankingReconciliation.listAccounts({
    client: ctx.client,
    companyId: ctx.companyId,
    actor: ctx.actor,
    via: ctx.via,
    permissions: caller.permissions,
  });
  const lines = items.map((a) => a.unreconciledStatementCount);
  return { count: lines.reduce((s, n) => s + n, 0), accounts: lines.filter((n) => n > 0).length };
}

export async function businessAlerts(ctx: DashboardCtx, caller: DashboardCaller): Promise<BusinessAlertsView> {
  const today = todayInKolkata();
  const show = (tile: Parameters<typeof canSeeTile>[1]): boolean => canSeeTile(caller, tile);
  const none = Promise.resolve(null);

  const [overdueReceivables, overduePayables, dueReceivable, duePayable, lowStock, unreconciled, unassigned] = await Promise.all([
    show('overdueReceivables') ? overdueFigure(ctx, 'receivable', today) : none,
    show('overduePayables') ? overdueFigure(ctx, 'payable', today) : none,
    show('dueThisWeekReceivable') ? dueThisWeekFigure(ctx, 'receivable', today) : none,
    show('dueThisWeekPayable') ? dueThisWeekFigure(ctx, 'payable', today) : none,
    show('lowStock') ? lowStockFigure(ctx) : none,
    show('unreconciledBankLines') ? unreconciledFigure(ctx, caller) : none,
    show('unassignedStatementLines') ? statementReview.getSummary(ctx.client, ctx.companyId, undefined).then((s) => ({ count: s.unassignedCount })) : none,
  ]);
  return {
    asOf: today,
    overdueReceivables,
    overduePayables,
    dueThisWeek: dueReceivable || duePayable ? { receivable: dueReceivable, payable: duePayable } : null,
    lowStock,
    unreconciledBankLines: unreconciled,
    unassignedStatementLines: unassigned,
    generatedAt: new Date().toISOString(),
  };
}
