import {
  balanceSheetQuery,
  cashFlowQuery,
  fundFlowQuery,
  profitAndLossQuery,
  type BalanceSheetResponse,
  type CashFlowResponse,
  type CashFlowRow,
  type FundFlowLine,
  type FundFlowResponse,
  type ProfitAndLossResponse,
  type ReportCell,
  type ReportTable,
  type ReportTableColumn,
  type ReportTableRow,
  type FinancialStatementColumn,
  type FinancialStatementRow,
} from '@books/shared';

import { defineReport, registerReport } from './reports.registry.js';
import type { ReportCtx } from './reports.types.js';
import { formatDate } from '../../lib/format.js';
import * as accountingCashFlow from '../accounting/accounting.cash-flow.service.js';
import * as accountingFundFlow from '../accounting/accounting.fund-flow.service.js';
import * as accountingReports from '../accounting/accounting.reports.service.js';

/**
 * T-1704 - Profit & Loss and Balance Sheet. `run` calls the accounting read service (the same function behind the
 * JSON), `toTable` lays the typed data out vertically for the exports: trading account, P&L account, then the
 * balance sheet's liabilities block above its assets block. Every subtotal is the service's own total, never a
 * re-sum, so a file matches the JSON to the paisa. Statements are small (a chart of accounts, not transactions),
 * so there is no row-limit guard.
 */
const acct = (ctx: ReportCtx) => ({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor });

const label = (labelKey: string): ReportCell => ({ labelKey });

const amountKey = (i: number): string => `a${i}`;

function amountColumns(columns: FinancialStatementColumn[]): ReportTableColumn[] {
  if (columns.length === 1) return [{ key: amountKey(0), labelKey: 'col.amount', kind: 'money' }];
  return columns.map((c, i): ReportTableColumn => ({
    key: amountKey(i),
    labelKey: c.key === 'total' ? 'col.total' : c.key === 'asOf' || c.key === 'compare' ? `col.${c.key}` : `col.month.m${c.key.slice(5, 7)}`,
    kind: 'money',
  }));
}

function amountCells(amounts: string[]): Record<string, ReportCell> {
  return Object.fromEntries(amounts.map((a, i) => [amountKey(i), a]));
}

const depthOf = (d: number): number => Math.min(Math.max(d, 0), 6);

/** Statement rows as table rows, indented one level under their section heading. */
function sectionRows(rows: FinancialStatementRow[]): ReportTableRow[] {
  return rows.map(
    (r): ReportTableRow => ({
      kind: r.kind === 'group' ? 'group' : 'data',
      depth: depthOf(r.depth + 1),
      cells: { name: r.labelKey ? label(r.labelKey) : r.name, ...amountCells(r.amounts) },
    }),
  );
}

const heading = (labelKey: string): ReportTableRow => ({ kind: 'group', depth: 0, cells: { name: label(labelKey) } });
const totalRow = (kind: 'subtotal' | 'total', labelKey: string, amounts: string[]): ReportTableRow => ({
  kind,
  depth: 0,
  cells: { name: label(labelKey), ...amountCells(amounts) },
});

function stockFootnotes(warnings: { code: string }[]): string[] {
  return [
    ...(warnings.some((w) => w.code === 'REPORTS_STOCK_COST_MISSING') ? ['footnote.stockCostMissing'] : []),
    ...(warnings.some((w) => w.code === 'REPORTS_STOCK_LEDGER_BALANCE') ? ['footnote.stockLedgerBalance'] : []),
  ];
}

registerReport(
  defineReport({
    key: 'profit_and_loss',
    params: profitAndLossQuery,
    run: (ctx, params) => accountingReports.profitAndLoss(acct(ctx), params),
    toTable: async (_ctx, data: ProfitAndLossResponse, params): Promise<ReportTable> => {
      const rows: ReportTableRow[] = [
        heading('section.trading'),
        ...sectionRows(data.trading.debit),
        totalRow('subtotal', 'row.totalDebit', data.trading.debitTotal),
        ...sectionRows(data.trading.credit),
        totalRow('subtotal', 'row.totalCredit', data.trading.creditTotal),
        totalRow('total', 'row.grossProfitLoss', data.grossProfit),
        heading('section.profitLoss'),
        ...sectionRows(data.pnl.debit),
        totalRow('subtotal', 'row.totalDebit', data.pnl.debitTotal),
        ...sectionRows(data.pnl.credit),
        totalRow('subtotal', 'row.totalCredit', data.pnl.creditTotal),
        totalRow('total', 'row.netProfitLoss', data.netProfit),
      ];
      return {
        titleKey: 'title.profit_and_loss',
        subtitle: {
          range: { from: params.dateFrom, to: params.dateTo },
          filters: [
            { labelKey: 'filter.financialYear', value: data.range.fyLabel },
            ...(params.columns === 'monthly' ? [{ labelKey: 'filter.columns', valueKey: 'value.monthly' }] : []),
            ...(params.showZero ? [{ labelKey: 'filter.showZero', valueKey: 'value.shown' }] : []),
          ],
        },
        orientation: params.columns === 'monthly' ? 'landscape' : 'portrait',
        columns: [{ key: 'name', labelKey: 'col.particulars', kind: 'text' }, ...amountColumns(data.columns)],
        rows,
        footnoteKeys: stockFootnotes(data.meta.warnings),
      };
    },
  }),
);

registerReport(
  defineReport({
    key: 'balance_sheet',
    params: balanceSheetQuery,
    run: (ctx, params) => accountingReports.balanceSheet(acct(ctx), params),
    toTable: async (_ctx, data: BalanceSheetResponse, params): Promise<ReportTable> => {
      const rows: ReportTableRow[] = [
        heading('section.liabilities'),
        ...sectionRows(data.liabilities),
        totalRow('total', 'row.totalLiabilities', data.totals.liabilities),
        heading('section.assets'),
        ...sectionRows(data.assets),
        totalRow('total', 'row.totalAssets', data.totals.assets),
      ];
      return {
        titleKey: 'title.balance_sheet',
        subtitle: {
          asOf: params.asOf,
          filters: [
            ...(params.compareAsOf ? [{ labelKey: 'filter.compareAsOf', value: formatDate(params.compareAsOf) }] : []),
            ...(params.showZero ? [{ labelKey: 'filter.showZero', valueKey: 'value.shown' }] : []),
          ],
        },
        orientation: 'portrait',
        columns: [{ key: 'name', labelKey: 'col.particulars', kind: 'text' }, ...amountColumns(data.columns)],
        rows,
        footnoteKeys: stockFootnotes(data.meta.warnings),
      };
    },
  }),
);

// ------------------------------------------------------------------ T-1705

const CF_COLUMNS: ReportTableColumn[] = [
  { key: 'name', labelKey: 'col.particulars', kind: 'text' },
  { key: 'a0', labelKey: 'col.amount', kind: 'money' },
];

/** Group and ledger rows are plain names (a table cell cannot carry a parameterised label), indented under the heading. */
function cashFlowRows(rows: CashFlowRow[], baseDepth: number): ReportTableRow[] {
  return rows.map(
    (r): ReportTableRow => ({
      kind: r.kind === 'group' ? 'group' : 'data',
      depth: depthOf(r.depth + baseDepth),
      cells: { name: r.labelKey ? label(r.labelKey) : r.name, a0: r.amount },
    }),
  );
}

registerReport(
  defineReport({
    key: 'cash_flow',
    params: cashFlowQuery,
    run: (ctx, params) => accountingCashFlow.cashFlow(acct(ctx), params),
    toTable: async (_ctx, data: CashFlowResponse, params): Promise<ReportTable> => {
      const line = (labelKey: string, amount: string, depth = 1): ReportTableRow => ({ kind: 'data', depth, cells: { name: label(labelKey), a0: amount } });
      const rows: ReportTableRow[] = [
        heading('section.operating'),
        line('row.netProfit', data.operating.netProfit),
        ...cashFlowRows(data.operating.adjustments, 1),
        totalRow('subtotal', 'row.beforeWorkingCapital', [data.operating.beforeWorkingCapital]),
        ...cashFlowRows(data.operating.workingCapital, 1),
        totalRow('subtotal', 'row.operatingTotal', [data.operating.total]),
        heading('section.investing'),
        ...cashFlowRows(data.investing.rows, 1),
        totalRow('subtotal', 'row.investingTotal', [data.investing.total]),
        heading('section.financing'),
        ...cashFlowRows(data.financing.rows, 1),
        totalRow('subtotal', 'row.financingTotal', [data.financing.total]),
        totalRow('total', 'row.netChange', [data.netChange]),
        line('row.openingCash', data.cash.opening, 0),
        totalRow('total', 'row.closingCash', [data.cash.closing]),
      ];
      return {
        titleKey: 'title.cash_flow',
        subtitle: {
          range: { from: params.dateFrom, to: params.dateTo },
          filters: [
            { labelKey: 'filter.financialYear', value: data.range.fyLabel },
            ...(params.showZero ? [{ labelKey: 'filter.showZero', valueKey: 'value.shown' }] : []),
          ],
        },
        orientation: 'portrait',
        columns: CF_COLUMNS,
        rows,
        footnoteKeys: [
          ...stockFootnotes(data.meta.warnings),
          ...(data.meta.warnings.some((w) => w.code === 'REPORTS_CASH_FLOW_UNCLASSIFIED_GROUP') ? ['footnote.cashFlowUnclassified'] : []),
        ],
      };
    },
  }),
);

// ------------------------------------------------------------------ T-6701 fund flow

const FUND_COLUMNS: ReportTableColumn[] = [
  { key: 'name', labelKey: 'col.particulars', kind: 'text' },
  { key: 'opening', labelKey: 'col.openingBalance', kind: 'signed_money' },
  { key: 'closing', labelKey: 'col.closingBalance', kind: 'signed_money' },
  { key: 'a0', labelKey: 'col.amount', kind: 'signed_money' },
];

registerReport(
  defineReport({
    key: 'fund_flow',
    params: fundFlowQuery,
    run: (ctx, params) => accountingFundFlow.fundFlow(acct(ctx), params),
    toTable: async (_ctx, data: FundFlowResponse, params): Promise<ReportTable> => {
      const nameOf = (l: Pick<FundFlowLine, 'name' | 'labelKey'>): ReportCell => (l.labelKey ? label(`fund.${l.labelKey}`) : l.name);
      const lines = (rows: FundFlowLine[]): ReportTableRow[] => rows.map((r) => ({ kind: 'data', depth: 1, cells: { name: nameOf(r), a0: r.amount } }));
      const side = (key: 'asset' | 'liability'): ReportTableRow[] =>
        data.workingCapital.rows
          .filter((r) => r.side === key)
          .map((r) => ({ kind: 'data', depth: 1, cells: { name: nameOf(r), opening: r.opening, closing: r.closing, a0: r.change } }));
      return {
        titleKey: 'title.fund_flow',
        subtitle: {
          range: { from: params.dateFrom, to: params.dateTo },
          filters: [
            { labelKey: 'filter.financialYear', value: data.range.fyLabel },
            ...(params.showZero ? [{ labelKey: 'filter.showZero', valueKey: 'value.shown' }] : []),
          ],
        },
        orientation: 'landscape',
        columns: FUND_COLUMNS,
        rows: [
          heading('section.fundsFromOperations'),
          ...lines(data.operations.rows),
          totalRow('subtotal', 'fund.funds', [data.operations.total]),
          heading('section.sources'),
          ...lines(data.sources.rows),
          totalRow('subtotal', 'row.sourcesTotal', [data.sources.total]),
          heading('section.applications'),
          ...lines(data.applications.rows),
          totalRow('subtotal', 'row.applicationsTotal', [data.applications.total]),
          totalRow('total', 'row.fundsNet', [data.net]),
          heading('section.currentAssets'),
          ...side('asset'),
          heading('section.currentLiabilities'),
          ...side('liability'),
          {
            kind: 'total',
            depth: 0,
            cells: { name: label('row.workingCapital'), opening: data.workingCapital.opening, closing: data.workingCapital.closing, a0: data.workingCapital.change },
          },
        ],
        footnoteKeys: ['footnote.fundFlow', ...stockFootnotes(data.meta.warnings)],
      };
    },
  }),
);
