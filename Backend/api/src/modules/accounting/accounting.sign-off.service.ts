import type { FinancialStatementRow, SignOffFigures, SignOffRow } from '@books/shared';
import { Decimal } from 'decimal.js';

import * as reports from './accounting.reports.service.js';
import { addDays, financialYearOf, type FyBounds } from './accounting.rules.js';
import type { AccountingCtx } from './accounting.types.js';
import * as mastersService from '../masters/masters.service.js';

/** The yearly accounts a customer approves: profit and loss for the year, and the balance sheet on its last day. */

const YEARS_OFFERED = 6;

/** Financial years that have ended and that the books cover, newest first. */
export async function endedYears(ctx: AccountingCtx): Promise<FyBounds[]> {
  const { today, startMonth, firstFyStart } = await reports.loadBooks(ctx);
  const years: FyBounds[] = [];
  for (let fy = financialYearOf(addDays(financialYearOf(today, startMonth).startDate, -1), startMonth); fy.startDate >= firstFyStart && years.length < YEARS_OFFERED; ) {
    years.push(fy);
    fy = financialYearOf(addDays(fy.startDate, -1), startMonth);
  }
  return years;
}

const amountOf = (r: FinancialStatementRow): string => r.amounts[0] ?? '0.00';
const sum = (values: string[]): string => values.reduce((a, v) => a.plus(v), new Decimal(0)).toFixed(2);
const lineOf = (r: FinancialStatementRow): SignOffRow => ({ ...(r.labelKey ? { key: r.labelKey.replace(/^row\./, '') } : { name: r.name }), amount: amountOf(r), level: Math.min(r.depth, 6) });
/** Leaves out the carried-forward gross result: it is not income or a cost of its own. */
const real = (rows: FinancialStatementRow[]): FinancialStatementRow[] => rows.filter((r) => r.kind !== 'synthetic');
const rootsTotal = (rows: FinancialStatementRow[]): string => sum(rows.filter((r) => r.depth === 0).map(amountOf));

export interface YearFigures {
  figures: SignOffFigures;
  /** What must stay the same for an approval to stand. */
  facts: unknown;
}

export async function yearFigures(ctx: AccountingCtx, fy: Pick<FyBounds, 'startDate' | 'endDate'>): Promise<YearFigures> {
  const [pnl, sheet, system] = await Promise.all([
    reports.profitAndLoss(ctx, { dateFrom: fy.startDate, dateTo: fy.endDate, columns: 'total', showZero: false }),
    reports.balanceSheet(ctx, { asOf: fy.endDate, showZero: false }),
    mastersService.listSystemGroupIds(ctx.client, ctx.companyId),
  ]);
  const income = real([...pnl.trading.credit, ...pnl.pnl.credit]);
  const costs = real([...pnl.trading.debit, ...pnl.pnl.debit]);
  const profit = pnl.netProfit[0] ?? '0.00';
  // Single customers and suppliers stay out of the picture; they still count in the facts below.
  const summed = (rows: FinancialStatementRow[]): SignOffRow[] => rows.filter((r) => r.kind !== 'ledger').map(lineOf);
  const section = (key: string, rows: SignOffRow[], total: string) => ({ key, rows: [...rows, { key: 'total', amount: total, total: true }] });

  const figures: SignOffFigures = {
    highlights: [
      { key: 'income', amount: rootsTotal(income) },
      { key: 'costs', amount: rootsTotal(costs) },
      { key: 'profit', amount: profit, total: true },
      { key: 'owns', amount: sheet.totals.assets[0] ?? '0.00' },
    ],
    sections: [
      section('income', income.map(lineOf), rootsTotal(income)),
      section('costs', costs.map(lineOf), rootsTotal(costs)),
      section('owns', summed(sheet.assets), sheet.totals.assets[0] ?? '0.00'),
      section('owes', summed(sheet.liabilities), sheet.totals.liabilities[0] ?? '0.00'),
    ],
  };

  // Closing the year moves the profit into the owner's capital. That is the same money in another place, so capital and
  // profit count as one figure and an approval survives the closing.
  let inCapital = false;
  const owed: [string, string][] = [];
  for (const r of sheet.liabilities) {
    if (r.depth === 0) inCapital = r.id === system.capital_account || r.id === 'pnl-account';
    if (!inCapital && r.kind !== 'group' && r.kind !== 'synthetic') owed.push([r.id, amountOf(r)]);
  }
  const leaves = (rows: FinancialStatementRow[]): [string, string][] => rows.filter((r) => r.kind !== 'group').map((r) => [r.id, amountOf(r)]);
  const inOrder = (rows: [string, string][]): [string, string][] => [...rows].sort((a, b) => a[0].localeCompare(b[0]));
  const ownFunds = new Decimal(sheet.totals.liabilities[0] ?? '0').minus(sum(owed.map(([, v]) => v))).toFixed(2);
  return { figures, facts: { profit, income: inOrder(leaves(income)), costs: inOrder(leaves(costs)), owns: inOrder(leaves(sheet.assets)), owes: inOrder(owed), ownFunds } };
}
