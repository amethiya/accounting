import { CA_FORMAT_SECTIONS, caBalanceSheetQuery, type CaBalanceSheetResponse, type ReportCell, type ReportTable, type ReportTableRow } from '@books/shared';

import { caBalanceSheet } from './reports.ca-format.service.js';
import { defineReport, registerReport } from './reports.registry.js';
import { formatDate } from '../../lib/format.js';

/** T-5801 - the statement and all its notes as one table, so an export or a print is the whole document. */
const label = (key: string): ReportCell => ({ labelKey: `caFormat.${key}` });
const amountCells = (amounts: (string | null)[]): Record<string, ReportCell> => Object.fromEntries(amounts.map((a, i) => [`a${i}`, a]));

function statementRows(data: CaBalanceSheetResponse): ReportTableRow[] {
  const rows: ReportTableRow[] = [];
  for (const side of ['liability', 'asset'] as const) {
    rows.push({ kind: 'group', depth: 0, cells: { name: label(`side.${side}`) } });
    for (const s of CA_FORMAT_SECTIONS.filter((x) => x.side === side)) {
      const lines = data.lines.filter((l) => (s.heads as readonly string[]).includes(l.head));
      if (lines.length === 0) continue;
      rows.push({ kind: 'group', depth: 1, cells: { name: label(`section.${s.key}`) } });
      for (const l of lines) rows.push({ kind: 'data', depth: 2, cells: { name: label(`head.${l.head}`), note: String(l.noteNo), ...amountCells(l.amounts) } });
      rows.push({ kind: 'subtotal', depth: 1, cells: { name: label(`sectionTotal.${s.key}`), ...amountCells(data.sectionTotals[s.key]!) } });
    }
    rows.push({ kind: 'total', depth: 0, cells: { name: label('row.total'), ...amountCells(side === 'asset' ? data.totals.assets : data.totals.liabilities) } });
  }
  return rows;
}

function noteRows(data: CaBalanceSheetResponse): ReportTableRow[] {
  const textOf = new Map(data.texts.map((t) => [t.key, t.text]));
  return data.notes.flatMap((n): ReportTableRow[] => [
    { kind: 'group', depth: 0, cells: { name: n.head ? label(`head.${n.head}`) : label(`text.${n.textKey!}`), note: String(n.no) } },
    ...n.rows.map((r): ReportTableRow => ({
      kind: r.kind === 'heading' ? 'group' : r.kind === 'total' ? 'subtotal' : 'data',
      depth: r.depth + 1,
      cells: { name: r.labelKey ? label(`row.${r.labelKey}`) : r.name, note: r.percent ? `${r.percent}%` : null, ...amountCells(r.amounts) },
    })),
    ...(n.textKey ? textOf.get(n.textKey)!.split('\n').filter((line) => line.trim() !== '') : []).map((line): ReportTableRow => ({ kind: 'note', depth: 1, cells: { name: line } })),
  ]);
}

registerReport(
  defineReport({
    key: 'balance_sheet_ca',
    params: caBalanceSheetQuery,
    run: (ctx, params) => caBalanceSheet(ctx, params.asOf),
    toTable: async (_ctx, data: CaBalanceSheetResponse, params): Promise<ReportTable> => ({
      titleKey: 'title.balance_sheet_ca',
      subtitle: { asOf: params.asOf, filters: data.columns[1] ? [{ labelKey: 'filter.previousYear', value: formatDate(data.columns[1].asOf) }] : [] },
      orientation: 'portrait',
      columns: [
        { key: 'name', labelKey: 'col.particulars', kind: 'text' },
        { key: 'note', labelKey: 'col.noteNumber', kind: 'text', align: 'center', nowrap: true },
        ...data.columns.map((c, i) => ({ key: `a${i}`, labelKey: c.key === 'asOf' ? 'col.thisYear' : 'col.previousYear', kind: 'money' as const })),
      ],
      rows: [...statementRows(data), { kind: 'group', depth: 0, cells: { name: label('row.notes') } }, ...noteRows(data)],
      footnoteKeys: ['footnote.caFormatNotes', 'footnote.caFormatReview'],
    }),
  }),
);
