import {
  interestChargesSummaryQuery,
  statementCategorySummaryQuery,
  type InterestChargesSection,
  type ReportCell,
  type ReportKey,
  type ReportMeta,
  type ReportTable,
  type ReportTableRow,
  type StatementCategoryTotals,
} from '@books/shared';

import { interestCharges } from './reports.interest-ledgers.js';
import { defineReport, registerReport } from './reports.registry.js';
import { moneyOrBlank } from './reports.table.js';
import * as mastersService from '../masters/masters.service.js';
import { assertRegisterRange } from '../sales/sales.reports.service.js';
import * as statementSummary from '../statement/statement.category-summary.service.js';

/** T-2004 - tax-filing support: the bank statement per group, and interest and charges per ledger. */
const label = (labelKey: string): ReportCell => ({ labelKey });

function metaOf(key: ReportKey, dateFrom: string, dateTo: string): ReportMeta {
  return { key, generatedAt: new Date().toISOString(), range: { from: dateFrom, to: dateTo }, currency: 'INR', warnings: [] };
}

// ------------------------------------------------- statement category summary

registerReport(
  defineReport({
    key: 'statement_category_summary',
    params: statementCategorySummaryQuery,
    run: async (ctx, params) => {
      assertRegisterRange(params.dateFrom, params.dateTo);
      const account = params.bankAccountId ? await mastersService.getBankAccount(ctx.client, ctx.companyId, params.bankAccountId) : null;
      const summary = await statementSummary.getCategoryTotals(ctx, params);
      return { ...summary, bankAccount: account ? { id: account.id, name: account.name } : null, meta: metaOf('statement_category_summary', params.dateFrom, params.dateTo) };
    },
    toTable: async (_ctx, data, params): Promise<ReportTable> => {
      const cells = (t: StatementCategoryTotals): ReportTableRow['cells'] => ({
        transactions: String(t.transactions),
        posted: String(t.posted),
        payments: moneyOrBlank(t.payments),
        receipts: moneyOrBlank(t.receipts),
        net: t.net,
      });
      const rows: ReportTableRow[] = [];
      for (const [side, heading, total] of [
        ['purchase', 'section.moneyOut', 'row.moneyOutTotal'],
        ['sales', 'section.moneyIn', 'row.moneyInTotal'],
      ] as const) {
        const lines = data.data.filter((r) => r.side === side);
        if (lines.length === 0) continue;
        rows.push({ kind: 'group', depth: 0, cells: { group: label(heading) } });
        for (const r of lines) rows.push({ kind: 'data', depth: 1, cells: { group: r.name, linkedTo: r.linkedTo?.name ?? label('row.notLinked'), ...cells(r) } });
        rows.push({ kind: 'subtotal', depth: 0, cells: { group: label(total), ...cells(data.sides[side]) } });
      }
      if (data.notGrouped.transactions > 0) rows.push({ kind: 'data', depth: 0, cells: { group: label('row.notGrouped'), ...cells(data.notGrouped) } });
      rows.push({ kind: 'total', depth: 0, cells: { group: label('row.total'), ...cells(data.totals) } });
      return {
        titleKey: 'title.statement_category_summary',
        subtitle: {
          range: { from: params.dateFrom, to: params.dateTo },
          filters: data.bankAccount ? [{ labelKey: 'filter.bankAccount', value: data.bankAccount.name }] : [],
        },
        orientation: 'landscape',
        columns: [
          { key: 'group', labelKey: 'col.statementGroup', kind: 'text' },
          { key: 'linkedTo', labelKey: 'col.linkedTo', kind: 'text' },
          { key: 'transactions', labelKey: 'col.transactions', kind: 'count' },
          { key: 'posted', labelKey: 'col.posted', kind: 'count' },
          { key: 'payments', labelKey: 'col.payments', kind: 'money' },
          { key: 'receipts', labelKey: 'col.receipts', kind: 'money' },
          { key: 'net', labelKey: 'col.net', kind: 'signed_money' },
        ],
        rows,
      };
    },
  }),
);

// ------------------------------------------------- interest and charges summary

registerReport(
  defineReport({
    key: 'interest_charges_summary',
    params: interestChargesSummaryQuery,
    run: async (ctx, params) => {
      assertRegisterRange(params.dateFrom, params.dateTo);
      return { ...(await interestCharges(ctx, params)), meta: metaOf('interest_charges_summary', params.dateFrom, params.dateTo) };
    },
    toTable: async (_ctx, data, params): Promise<ReportTable> => {
      const block = (heading: string, total: string, s: InterestChargesSection): ReportTableRow[] => [
        { kind: 'group', depth: 0, cells: { ledger: label(heading) } },
        ...(s.rows.length === 0 ? [{ kind: 'note' as const, depth: 1, cells: { ledger: label('row.noLedgers') } }] : []),
        ...s.rows.map(
          (r): ReportTableRow => ({ kind: 'data', depth: 1, cells: { ledger: r.name, group: r.groupName, debit: moneyOrBlank(r.debit), credit: moneyOrBlank(r.credit), net: r.net } }),
        ),
        { kind: 'subtotal', depth: 0, cells: { ledger: label(total), debit: s.debit, credit: s.credit, net: s.net } },
      ];
      return {
        titleKey: 'title.interest_charges_summary',
        subtitle: { range: { from: params.dateFrom, to: params.dateTo }, filters: [] },
        // What was counted is part of the report: the ledgers are a guess by name unless the user chose them.
        preamble: { lines: [{ labelKey: 'filter.ledgersIncluded', value: [...data.paid.rows, ...data.received.rows].map((r) => r.name).join(', ') || '-' }] },
        orientation: 'portrait',
        columns: [
          { key: 'ledger', labelKey: 'col.ledger', kind: 'text' },
          { key: 'group', labelKey: 'col.group', kind: 'text' },
          { key: 'debit', labelKey: 'col.debit', kind: 'money' },
          { key: 'credit', labelKey: 'col.credit', kind: 'money' },
          { key: 'net', labelKey: 'col.net', kind: 'signed_money' },
        ],
        rows: [
          ...block('section.interestPaid', 'row.interestPaidTotal', data.paid),
          ...block('section.interestReceived', 'row.interestReceivedTotal', data.received),
        ],
      };
    },
  }),
);
