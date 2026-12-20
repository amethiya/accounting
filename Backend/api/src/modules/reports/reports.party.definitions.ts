import {
  EXPORT_ROW_LIMIT,
  balanceConfirmationQuery,
  dueDatesQuery,
  partyStatementQuery,
  type BalanceConfirmationResponse,
  type PartyStatementResponse,
  type ReportBalanceCell,
  type ReportPreamble,
  outstandingQuery,
  type OutstandingBillResponse,
  type OutstandingPartyResponse,
  type OutstandingQuery,
  type OutstandingSide,
  type ReportCell,
  type ReportTable,
  type ReportTableColumn,
  type ReportTableFilter,
  type ReportTableRow,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as outstandingService from './reports.outstanding.service.js';
import * as partyStatementService from './reports.party-statement.service.js';
import { defineReport, registerReport } from './reports.registry.js';
import { balanceCell } from './reports.table.js';
import type { ReportCtx } from './reports.types.js';
import { AppError } from '../../common/errors.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * T-1710 - the party reports: receivables, payables (party-wise and bill-wise) and due dates. `run` calls the
 * reports outstanding service (which composes the owning modules' read services); with `{ export: true }` it asks
 * for one page of the export limit plus one and refuses a larger report. `toTable` uses the response's own totals,
 * never a re-sum, so the file matches the JSON to the paisa.
 */
const label = (labelKey: string): ReportCell => ({ labelKey });

function guardTotal(total: number): void {
  if (total > EXPORT_ROW_LIMIT) throw new AppError('REPORTS_EXPORT_TOO_LARGE', { rows: total, limit: EXPORT_ROW_LIMIT });
}

async function partyFilter(ctx: ReportCtx, partyId: string | undefined): Promise<ReportTableFilter[]> {
  if (!partyId) return [];
  const name = await mastersService.getParty(ctx.client, ctx.companyId, partyId).then(
    (p) => p.name,
    () => partyId,
  );
  return [{ labelKey: 'filter.party', value: name }];
}

async function outstandingFilters(ctx: ReportCtx, side: OutstandingSide, p: OutstandingQuery): Promise<ReportTableFilter[]> {
  const f: ReportTableFilter[] = [{ labelKey: 'filter.side', valueKey: `side.${side}` }];
  f.push({ labelKey: 'filter.basis', valueKey: p.basis === 'due_date' ? 'value.dueDate' : 'value.docDate' });
  f.push(...(await partyFilter(ctx, p.partyId)));
  if (p.search) f.push({ labelKey: 'filter.search', value: p.search });
  if (p.overdueOnly) f.push({ labelKey: 'filter.overdueOnly', valueKey: 'value.yes' });
  if (p.bucket) f.push({ labelKey: 'filter.bucket', valueKey: `bucket.${p.bucket}` });
  if (p.minAmount) f.push({ labelKey: 'filter.minAmount', value: p.minAmount });
  return f;
}

const BUCKET_COLUMNS: ReportTableColumn[] = [
  { key: 'd0_30', labelKey: 'col.d0_30', kind: 'money' },
  { key: 'd31_60', labelKey: 'col.d31_60', kind: 'money' },
  { key: 'd61_90', labelKey: 'col.d61_90', kind: 'money' },
  { key: 'd90_plus', labelKey: 'col.d90_plus', kind: 'money' },
];

function partyTable(side: OutstandingSide, data: OutstandingPartyResponse, filters: ReportTableFilter[]): ReportTable {
  const dueBasis = data.basis === 'due_date';
  const rows: ReportTableRow[] = data.data.map((r) => ({
    kind: 'data',
    depth: 0,
    cells: {
      party: r.name,
      gstin: r.gstin,
      notDue: r.notDue,
      ...r.buckets,
      onAccount: r.onAccount,
      netOutstanding: r.netOutstanding,
    },
  }));
  rows.push({
    kind: 'total',
    depth: 0,
    cells: { party: label('row.total'), notDue: data.totals.notDue, ...data.totals.buckets, onAccount: data.totals.onAccount, netOutstanding: data.totals.netOutstanding },
  });
  const columns: ReportTableColumn[] = [
    { key: 'party', labelKey: side === 'receivable' ? 'col.customer' : 'col.supplier', kind: 'text' },
    { key: 'gstin', labelKey: 'col.gstin', kind: 'text' },
    ...(dueBasis ? [{ key: 'notDue', labelKey: 'col.notDue', kind: 'money' } satisfies ReportTableColumn] : []),
    ...BUCKET_COLUMNS,
    { key: 'onAccount', labelKey: 'col.onAccount', kind: 'signed_money' },
    { key: 'netOutstanding', labelKey: 'col.netOutstanding', kind: 'signed_money' },
  ];
  const footnoteKeys = ['footnote.onAccountNote'];
  if (data.meta.warnings.some((w) => w.code === 'REPORTS_ASOF_REALLOCATED')) footnoteKeys.push('footnote.asOfReallocated');
  return {
    titleKey: side === 'receivable' ? 'title.receivables' : 'title.payables',
    subtitle: { ...(data.meta.asOf ? { asOf: data.meta.asOf } : {}), filters },
    orientation: 'landscape',
    columns,
    rows,
    footnoteKeys,
  };
}

const BILL_COLUMNS = (side: OutstandingSide): ReportTableColumn[] => [
  { key: 'number', labelKey: 'col.number', kind: 'text' },
  { key: 'date', labelKey: 'col.date', kind: 'date' },
  { key: 'dueDate', labelKey: 'col.dueDate', kind: 'date' },
  { key: 'party', labelKey: side === 'receivable' ? 'col.customer' : 'col.supplier', kind: 'text' },
  { key: 'partyAmount', labelKey: 'col.amount', kind: 'money' },
  { key: 'adjustments', labelKey: 'col.adjustments', kind: 'money' },
  { key: 'settled', labelKey: side === 'receivable' ? 'col.received' : 'col.paid', kind: 'money' },
  { key: 'balance', labelKey: 'col.balance', kind: 'signed_money' },
  { key: 'days', labelKey: 'col.days', kind: 'count' },
  { key: 'bucket', labelKey: 'col.bucket', kind: 'text' },
];

function billCells(r: OutstandingBillResponse['data'][number]): Record<string, ReportCell> {
  return {
    number: r.number,
    date: r.date,
    dueDate: r.dueDate,
    party: r.partyName,
    partyAmount: r.partyAmount,
    adjustments: r.adjustments,
    settled: r.settled,
    balance: r.balance,
    days: String(r.days),
    bucket: label(`bucket.${r.bucket}`),
  };
}

function billTable(side: OutstandingSide, data: OutstandingBillResponse, filters: ReportTableFilter[]): ReportTable {
  const rows: ReportTableRow[] = data.data.map((r) => ({ kind: 'data', depth: 0, cells: billCells(r) }));
  rows.push({ kind: 'total', depth: 0, cells: { number: label('row.total'), balance: data.totals.total } });
  const footnoteKeys = data.meta.warnings.some((w) => w.code === 'REPORTS_ASOF_REALLOCATED') ? ['footnote.asOfReallocated'] : [];
  return {
    titleKey: side === 'receivable' ? 'title.receivables' : 'title.payables',
    subtitle: { ...(data.meta.asOf ? { asOf: data.meta.asOf } : {}), filters },
    orientation: 'landscape',
    columns: BILL_COLUMNS(side),
    rows,
    footnoteKeys,
  };
}

function defineOutstanding(side: OutstandingSide, key: 'receivables' | 'payables') {
  return defineReport({
    key,
    params: outstandingQuery,
    run: async (ctx, params, _caller, opts) => {
      const q = opts?.export ? { ...params, page: 1, pageSize: EXPORT_ROW_LIMIT + 1 } : params;
      const data = await outstandingService.outstanding(ctx, side, q);
      if (opts?.export) guardTotal(data.total);
      return data;
    },
    toTable: async (ctx, data, params): Promise<ReportTable> => {
      const filters = await outstandingFilters(ctx, side, params);
      return data.view === 'party' ? partyTable(side, data, filters) : billTable(side, data, filters);
    },
  });
}

registerReport(defineOutstanding('receivable', 'receivables'));
registerReport(defineOutstanding('payable', 'payables'));

registerReport(
  defineReport({
    key: 'due_dates',
    params: dueDatesQuery,
    run: (ctx, params) => outstandingService.dueDates(ctx, params),
    toTable: async (ctx, data, params): Promise<ReportTable> => {
      const rows: ReportTableRow[] = [];
      const block = (titleKey: string, items: OutstandingBillResponse['data'], total: string, totalKey: string): void => {
        rows.push({ kind: 'group', depth: 0, cells: { number: label(titleKey) } });
        for (const r of items) {
          rows.push({
            kind: 'data',
            depth: 1,
            cells: { number: r.number, dueDate: r.dueDate ?? r.date, party: r.partyName, balance: r.balance, days: String(r.overdueDays) },
          });
        }
        rows.push({ kind: 'subtotal', depth: 0, cells: { number: label(totalKey), balance: total } });
      };
      if (data.overdue.count > 0) block('row.overdueBlock', data.overdue.items, data.overdue.total, 'row.overdueTotal');
      for (const d of data.days) block('row.dueOn', d.items, d.total, 'row.dayTotal');
      if (rows.length === 0) rows.push({ kind: 'note', depth: 0, cells: { number: label('row.noneDue') } });
      const filters: ReportTableFilter[] = [{ labelKey: 'filter.side', valueKey: `side.${params.side}` }, ...(await partyFilter(ctx, params.partyId))];
      return {
        titleKey: 'title.due_dates',
        subtitle: { range: { from: params.from, to: params.to }, filters },
        orientation: 'landscape',
        columns: [
          { key: 'number', labelKey: 'col.number', kind: 'text' },
          { key: 'dueDate', labelKey: 'col.dueDate', kind: 'date' },
          { key: 'party', labelKey: params.side === 'receivable' ? 'col.customer' : 'col.supplier', kind: 'text' },
          { key: 'balance', labelKey: 'col.balance', kind: 'signed_money' },
          { key: 'days', labelKey: 'col.daysOverdue', kind: 'count' },
        ],
        rows,
      };
    },
  }),
);

// ------------------------------------------------------------ T-1711: party statement and balance confirmation

const nonZeroMoney = (amount: string): ReportCell => (new Decimal(amount).isZero() ? null : amount);

function partyPreamble(party: PartyStatementResponse['party']): ReportPreamble {
  return {
    lines: [
      { value: party.name },
      ...(party.billingAddress ? [{ labelKey: 'party.address', value: party.billingAddress }] : []),
      ...(party.gstin ? [{ labelKey: 'header.gstin', value: party.gstin }] : []),
    ],
  };
}

/** A signed open-item balance as a Dr/Cr cell for the side: receivable items are Dr, payable items Cr; a credit flips it. */
function signedBalanceCell(side: OutstandingSide, signed: string): ReportBalanceCell {
  const n = new Decimal(signed);
  const natural: 'dr' | 'cr' = side === 'receivable' ? 'dr' : 'cr';
  const opposite: 'dr' | 'cr' = natural === 'dr' ? 'cr' : 'dr';
  return { amount: n.abs().toFixed(2), side: n.isNegative() ? opposite : natural };
}

const STATEMENT_ENTRY_COLUMNS: ReportTableColumn[] = [
  { key: 'date', labelKey: 'col.date', kind: 'date' },
  { key: 'type', labelKey: 'col.type', kind: 'text', nowrap: true },
  { key: 'number', labelKey: 'col.number', kind: 'text', nowrap: true },
];

function statementEntryRows(data: PartyStatementResponse): ReportTableRow[] {
  return [
    { kind: 'group', depth: 0, cells: { narration: label('row.opening'), balance: balanceCell(data.opening) } },
    ...data.data.map(
      (r): ReportTableRow => ({
        kind: 'data',
        depth: 0,
        cells: {
          date: r.date,
          type: label(`voucherType.${r.type}`),
          number: r.number,
          particulars: r.particulars,
          narration: r.narration,
          debit: nonZeroMoney(r.debit),
          credit: nonZeroMoney(r.credit),
          balance: balanceCell(r.balance),
        },
      }),
    ),
    { kind: 'total', depth: 0, cells: { narration: label('row.total'), debit: data.totals.debit, credit: data.totals.credit } },
    { kind: 'total', depth: 0, cells: { narration: label('row.closing'), balance: balanceCell(data.closing) } },
  ];
}

function openItemRows(sections: NonNullable<PartyStatementResponse['openItems']>): ReportTableRow[] {
  const rows: ReportTableRow[] = [];
  for (const sec of sections) {
    rows.push({ kind: 'group', depth: 0, cells: { narration: label(`row.openItems.${sec.side}`) } });
    if (sec.items.length === 0) rows.push({ kind: 'note', depth: 1, cells: { narration: label('row.noOpenItems') } });
    for (const i of sec.items) {
      rows.push({
        kind: 'data',
        depth: 1,
        cells: {
          date: i.date,
          type: label(`openItem.${i.targetType}`),
          number: i.number,
          dueDate: i.dueDate,
          // The document amount sits on the side the document posted to (Dr for a sale, Cr for a purchase).
          [sec.side === 'receivable' ? 'debit' : 'credit']: i.partyAmount,
          balance: signedBalanceCell(sec.side, i.balance),
          days: String(Math.max(0, i.overdueDays)),
        },
      });
    }
    const bucket = (key: string, amount: string): ReportTableRow => ({
      kind: 'subtotal',
      depth: 1,
      cells: { narration: label(key), balance: signedBalanceCell(sec.side, amount) },
    });
    rows.push(bucket('bucket.not_due', sec.notDue));
    rows.push(bucket('bucket.d0_30', sec.buckets.d0_30));
    rows.push(bucket('bucket.d31_60', sec.buckets.d31_60));
    rows.push(bucket('bucket.d61_90', sec.buckets.d61_90));
    rows.push(bucket('bucket.d90_plus', sec.buckets.d90_plus));
    rows.push(bucket('col.onAccount', sec.onAccount));
    rows.push({ kind: 'total', depth: 0, cells: { narration: label('col.netOutstanding'), balance: signedBalanceCell(sec.side, sec.netOutstanding) } });
  }
  return rows;
}

registerReport(
  defineReport({
    key: 'party_statement',
    params: partyStatementQuery,
    run: async (ctx, params, _caller, opts) => {
      if (!opts?.export) return partyStatementService.partyStatement(ctx, params);
      const data = await partyStatementService.partyStatement(ctx, { ...params, page: 1, pageSize: EXPORT_ROW_LIMIT + 1 });
      guardTotal(data.total);
      return data;
    },
    toTable: async (_ctx, data, params): Promise<ReportTable> => {
      const withOpen = data.openItems !== null;
      const columns: ReportTableColumn[] = [
        ...STATEMENT_ENTRY_COLUMNS,
        ...(withOpen ? [{ key: 'dueDate', labelKey: 'col.dueDate', kind: 'date' } satisfies ReportTableColumn] : []),
        { key: 'particulars', labelKey: 'col.particulars', kind: 'text' },
        { key: 'narration', labelKey: 'col.narration', kind: 'text' },
        { key: 'debit', labelKey: 'col.debit', kind: 'money' },
        { key: 'credit', labelKey: 'col.credit', kind: 'money' },
        { key: 'balance', labelKey: 'col.balance', kind: 'balance' },
        ...(withOpen ? [{ key: 'days', labelKey: 'col.daysOverdue', kind: 'count' } satisfies ReportTableColumn] : []),
      ];
      const rows = statementEntryRows(data);
      if (data.openItems) rows.push(...openItemRows(data.openItems));
      return {
        titleKey: 'title.party_statement',
        preamble: partyPreamble(data.party),
        subtitle: {
          range: { from: params.dateFrom, to: params.dateTo },
          filters: [],
        },
        orientation: 'landscape',
        columns,
        rows,
        footnoteKeys: data.openItems ? ['footnote.onAccountNote'] : [],
      };
    },
  }),
);

// Q-RPT-04 A (built on the recommendation): a letter on the company's brand that states the balance as on the end
// date and asks the party to confirm it or send its own statement, with the ledger extract. No "deemed accepted"
// clause and no signature block. The wording is the `letter.*` keys of the server `reports` namespace (en, hi),
// the one place the company or its CA edits it.
registerReport(
  defineReport({
    key: 'balance_confirmation',
    params: balanceConfirmationQuery,
    run: (ctx, params) => partyStatementService.balanceConfirmation(ctx, params),
    toTable: async (_ctx, data: BalanceConfirmationResponse, params): Promise<ReportTable> => {
      const { statement } = data;
      return {
        titleKey: 'title.balance_confirmation',
        preamble: {
          ...partyPreamble(data.party),
          paragraphs: [
            { key: 'letter.intro', params: { amount: data.balance.amount, side: data.balance.side, date: params.dateTo } },
            { key: 'letter.request', params: {} },
            { key: 'letter.extractHeading', params: { dateFrom: params.dateFrom, dateTo: params.dateTo } },
          ],
        },
        subtitle: { asOf: params.dateTo, filters: [] },
        orientation: 'portrait',
        columns: [
          { key: 'date', labelKey: 'col.date', kind: 'date' },
          { key: 'type', labelKey: 'col.type', kind: 'text', nowrap: true },
          { key: 'number', labelKey: 'col.number', kind: 'text', nowrap: true },
          { key: 'narration', labelKey: 'col.narration', kind: 'text' },
          { key: 'debit', labelKey: 'col.debit', kind: 'money' },
          { key: 'credit', labelKey: 'col.credit', kind: 'money' },
          { key: 'balance', labelKey: 'col.balance', kind: 'balance' },
        ],
        rows: statementEntryRows(statement),
      };
    },
  }),
);
