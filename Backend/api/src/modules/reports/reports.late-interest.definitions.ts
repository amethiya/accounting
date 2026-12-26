import { lateInterestQuery, type ReportTable, type ReportTableRow } from '@books/shared';

import { defineReport, registerReport } from './reports.registry.js';
import { trimPercent } from './reports.table.js';
import * as lateInterest from '../late-interest/late-interest.service.js';

/** T-6703 - interest on late payments, party by party and bill by bill, with the days behind each figure. */
registerReport(
  defineReport({
    key: 'late_payment_interest',
    params: lateInterestQuery,
    run: (ctx, params) => lateInterest.lateInterest(ctx, params),
    toTable: async (_ctx, data, params): Promise<ReportTable> => {
      const rows: ReportTableRow[] = data.parties.flatMap((p) => [
        { kind: 'group' as const, depth: 0, cells: { party: p.partyName } },
        ...data.rows
          .filter((r) => r.partyId === p.partyId)
          .flatMap((r): ReportTableRow[] => [
            {
              kind: 'data',
              depth: 1,
              cells: { party: r.number, date: r.date, dueDate: r.dueDate, amount: r.billAmount, balance: r.unpaid, rate: trimPercent(r.annualRate), days: String(r.days), interest: r.interest },
            },
            // One line per stretch only where a part payment split the days.
            ...(r.periods.length > 1
              ? r.periods.map((s): ReportTableRow => ({ kind: 'data', depth: 2, cells: { party: { labelKey: 'row.stretch' }, date: s.from, dueDate: s.to, balance: s.balance, days: String(s.days), interest: s.interest } }))
              : []),
          ]),
        { kind: 'subtotal' as const, depth: 0, cells: { party: { labelKey: 'row.subtotal' }, interest: p.interest } },
      ]);
      rows.push({ kind: 'total', depth: 0, cells: { party: { labelKey: 'row.total' }, interest: data.totals.interest } });
      return {
        titleKey: 'title.late_payment_interest',
        subtitle: { range: { from: params.dateFrom, to: params.dateTo }, filters: [{ labelKey: 'filter.side', valueKey: `side.${params.side}` }] },
        orientation: 'landscape',
        columns: [
          { key: 'party', labelKey: 'col.party', kind: 'text' },
          { key: 'date', labelKey: 'col.date', kind: 'date' },
          { key: 'dueDate', labelKey: 'col.dueDate', kind: 'date' },
          { key: 'amount', labelKey: 'col.amount', kind: 'money' },
          { key: 'balance', labelKey: 'col.balance', kind: 'money' },
          { key: 'rate', labelKey: 'col.ratePerYear', kind: 'text' },
          { key: 'days', labelKey: 'col.lateDays', kind: 'count' },
          { key: 'interest', labelKey: 'col.interest', kind: 'money' },
        ],
        rows,
        footnoteKeys: ['footnote.lateInterest'],
      };
    },
  }),
);
