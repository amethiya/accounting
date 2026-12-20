import {
  EXPENSE_MONTHLY_MAX,
  EXPENSE_ROW_CATEGORIES_MAX,
  type ExpenseCategorySummaryQuery,
  type ExpenseCategorySummaryResponse,
  type ExpenseRegisterQuery,
  type ExpenseRegisterResponse,
  type ReportKey,
  type ReportMeta,
  type SettlementBase,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';

import * as repo from './expenses.reports.repository.js';
import { AppError } from '../../common/errors.js';
import * as mastersService from '../masters/masters.service.js';
import { assertRegisterRange } from '../sales/sales.reports.service.js';

/**
 * T-1707 - the expense registers' read service. The reports module calls only these two functions. Each is
 * company-filtered, reads POSTED expenses only (T-1706 D1), and takes every total from SQL `SUM` over NUMERIC.
 * Category and ledger names come from the masters public service. No permission decisions here (T-1701 D3).
 */
export interface ExpenseReportCtx {
  client: PoolClient;
  companyId: string;
}

const amount = (v: string): string => new Decimal(v).toFixed(2);
const paging = (page: number, pageSize: number): repo.Paging => ({ limit: pageSize, offset: (page - 1) * pageSize });

function envelope(total: number, page: number, pageSize: number): { page: number; pageSize: number; total: number; totalPages: number } {
  return { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

function metaOf(key: ReportKey, dateFrom: string, dateTo: string, warnings: ReportMeta['warnings'] = []): ReportMeta {
  return { key, generatedAt: new Date().toISOString(), range: { from: dateFrom, to: dateTo }, currency: 'INR', warnings };
}

const sums = (r: Omit<repo.ExpenseTotalsRecord, 'count'>) => ({
  taxable: amount(r.taxable),
  cgst: amount(r.cgst),
  sgst: amount(r.sgst),
  igst: amount(r.igst),
  cess: amount(r.cess),
  rcmTax: amount(r.rcm_tax),
  itc: amount(r.itc),
  total: amount(r.total),
});

export async function expenseRegister(ctx: ExpenseReportCtx, q: ExpenseRegisterQuery): Promise<ExpenseRegisterResponse> {
  assertRegisterRange(q.dateFrom, q.dateTo);
  const f: repo.ExpenseFilter = {
    companyId: ctx.companyId,
    dateFrom: q.dateFrom,
    dateTo: q.dateTo,
    categoryId: q.categoryId,
    paymentMode: q.paymentMode,
    supplierId: q.supplierId,
    includeVoided: q.includeVoided,
    groupBy: q.groupBy,
  };
  const [rows, totals, groups] = await Promise.all([
    repo.listExpenses(ctx.client, f, EXPENSE_ROW_CATEGORIES_MAX, paging(q.page, q.pageSize)),
    repo.expenseTotals(ctx.client, f),
    repo.expenseGroups(ctx.client, f),
  ]);
  return {
    data: rows.map((r) => ({
      id: r.id,
      number: r.number,
      date: r.date,
      paymentMode: r.payment_mode,
      supplierId: r.supplier_id,
      vendorName: r.vendor_name,
      vendorGstin: r.vendor_gstin,
      vendorBillNumber: r.vendor_bill_number,
      categories: r.categories,
      categoryCount: Number(r.category_count),
      ...sums(r),
      status: r.status,
      voucherId: r.voucher_id,
    })),
    ...envelope(Number(totals.count), q.page, q.pageSize),
    totals: sums(totals),
    groups: groups.map((g) => ({ key: g.key, label: g.label, totals: sums(g) })),
    meta: metaOf('expense_register', q.dateFrom, q.dateTo),
  };
}

/** `YYYY-MM` of every calendar month from the month of `dateFrom` to the month of `dateTo`. */
function monthsOf(dateFrom: string, dateTo: string): string[] {
  const out: string[] = [];
  let y = Number(dateFrom.slice(0, 4));
  let m = Number(dateFrom.slice(5, 7));
  const endY = Number(dateTo.slice(0, 4));
  const endM = Number(dateTo.slice(5, 7));
  while (y < endY || (y === endY && m <= endM)) {
    out.push(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

export async function expenseCategorySummary(ctx: ExpenseReportCtx, q: ExpenseCategorySummaryQuery): Promise<ExpenseCategorySummaryResponse> {
  assertRegisterRange(q.dateFrom, q.dateTo);
  const months = q.columns === 'monthly' ? monthsOf(q.dateFrom, q.dateTo) : [];
  if (months.length > EXPENSE_MONTHLY_MAX) {
    throw new AppError('REPORTS_PARAMS_INVALID', undefined, { fieldIssues: { columns: [{ code: 'TOO_LARGE' }] } });
  }
  const f: repo.CategoryFilter = { companyId: ctx.companyId, dateFrom: q.dateFrom, dateTo: q.dateTo, sort: q.sort };
  const [rows, totals, roundOffs] = await Promise.all([
    repo.listCategories(ctx.client, f, paging(q.page, q.pageSize)),
    repo.categoryTotals(ctx.client, f),
    repo.roundOffCount(ctx.client, f),
  ]);

  const ids = rows.map((r) => r.category_id);
  const categories = ids.length > 0 ? await mastersService.getExpenseCategoriesByIds(ctx.client, ctx.companyId, ids) : [];
  const ledgerIds = [...new Set(categories.flatMap((c) => (c.ledgerId ? [c.ledgerId] : [])))];
  const ledgers = ledgerIds.length > 0 ? await mastersService.listReportLedgers(ctx.client, ctx.companyId, ledgerIds) : [];
  const ledgerName = new Map(ledgers.map((l) => [l.id, l.name]));
  const ledgerOfCategory = new Map(categories.map((c) => [c.id, c.ledgerId ? (ledgerName.get(c.ledgerId) ?? null) : null]));

  const cells = new Map<string, string>();
  let monthTotals: string[] | undefined;
  if (months.length > 0) {
    const [cellRows, totalRows] = await Promise.all([repo.categoryMonthly(ctx.client, f, ids), repo.monthlyTotals(ctx.client, f)]);
    for (const c of cellRows) cells.set(`${c.category_id}|${c.month}`, c.total);
    const byMonth = new Map(totalRows.map((t) => [t.month, t.total]));
    monthTotals = months.map((m) => amount(byMonth.get(m) ?? '0'));
  }

  return {
    data: rows.map((r) => ({
      categoryId: r.category_id,
      name: r.name,
      ledgerName: ledgerOfCategory.get(r.category_id) ?? null,
      expenseCount: Number(r.expense_count),
      taxable: amount(r.taxable),
      tax: amount(r.tax),
      itc: amount(r.itc),
      total: amount(r.total),
      ...(months.length > 0 ? { monthly: months.map((m) => amount(cells.get(`${r.category_id}|${m}`) ?? '0')) } : {}),
    })),
    ...envelope(Number(totals.count), q.page, q.pageSize),
    totals: {
      expenseCount: Number(totals.expense_count),
      taxable: amount(totals.taxable),
      tax: amount(totals.tax),
      itc: amount(totals.itc),
      total: amount(totals.total),
      ...(monthTotals ? { monthly: monthTotals } : {}),
    },
    months,
    meta: metaOf('expense_category_summary', q.dateFrom, q.dateTo, roundOffs > 0 ? [{ code: 'REPORTS_ROUND_OFF_EXCLUDED', params: { count: String(roundOffs) } }] : []),
  };
}

/** T-1710 D2: payable expenses that may be open as at `asOf` (no adjustments exist for expenses); keyset pages of 5,000, uncapped. */
export async function listPayablesForAgeing(
  ctx: ExpenseReportCtx,
  args: { asOf: string; partyIds?: string[] | undefined },
): Promise<SettlementBase[]> {
  const out: SettlementBase[] = [];
  let after: string | null = null;
  for (;;) {
    const page = await repo.listPayablesForAgeing(ctx.client, ctx.companyId, args.asOf, args.partyIds ?? null, after);
    for (const r of page) {
      out.push({
        id: r.id, number: r.number, date: r.date, dueDate: r.due_date, partyId: r.party_id, partyName: r.party_name,
        status: r.status, partyAmount: r.total, adjustments: '0.00',
      });
    }
    if (page.length < repo.AGEING_PAGE) return out;
    after = page[page.length - 1]!.id;
  }
}
