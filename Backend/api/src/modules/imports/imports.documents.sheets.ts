import type { ImportSheetMapping } from '@books/shared';
import type { Decimal } from 'decimal.js';

import { mapSheets, type MappedSheet, type SheetFile } from './imports.sheets.js';
import { parseAmount, parseDate, parseQuantity, parseRate } from './imports.values.js';

/**
 * K3: reads a sheet of sales or purchases, one row per item sold or bought. Nothing is judged here: a cell is empty
 * (null), a value, or `unreadable`.
 */
export type Cell = Decimal | 'unreadable' | null;

export interface DocumentRow {
  side: 'sales' | 'purchases';
  /** ISO, null when the cell is empty, `unreadable` otherwise. */
  date: string | 'unreadable' | null;
  number: string | null;
  party: string | null;
  gstin: string | null;
  state: string | null;
  item: string | null;
  description: string | null;
  hsn: string | null;
  unit: string | null;
  quantity: Cell;
  rate: Cell;
  discountPercent: Cell;
  discount: Cell;
  taxable: Cell;
  gstRate: Cell;
  igst: Cell;
  cgst: Cell;
  sgst: Cell;
  cess: Cell;
  lineTotal: Cell;
  documentTotal: Cell;
  dueDate: string | null;
  reference: string | null;
  notes: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  reverseCharge: boolean;
  /** The sheet has columns for the tax amounts, so an empty one means no tax. */
  hasTaxColumns: boolean;
}

const text = (s: string): string | null => (s === '' || s === '-' || /^(n\.?a\.?|nil|null)$/i.test(s) ? null : s);
const cell = (raw: string, parse: (s: string) => Decimal | null): Cell => (raw === '' || raw === '-' ? null : (parse(raw) ?? 'unreadable'));
/** The number in `18%`, `GST 18%` or `IGST @ 18`. */
const percentCell = (raw: string): Cell => cell(raw, (s) => (/^(exempt|exempted|nil|nil rated|non gst|non-gst|zero)\b/i.test(s) ? parseAmount('0') : parseQuantity(/\d+(?:\.\d+)?/.exec(s)?.[0] ?? 'x')));
/** A discount. Excel keeps 10% as 0.1; a `0.5%` that says so itself is half a percent. */
const discountCell = (raw: string): Cell => {
  const value = percentCell(raw);
  return value !== null && value !== 'unreadable' && value.lt(1) && !raw.includes('%') ? value.times(100) : value;
};

function readRow(sheet: MappedSheet, row: string[], side: DocumentRow['side']): DocumentRow | null {
  const at = (field: string): string => sheet.at(row, field);
  const money = (field: string): Cell => cell(at(field), parseAmount);
  const rawDate = at('date');
  const r: DocumentRow = {
    side,
    date: rawDate === '' ? null : (parseDate(rawDate) ?? 'unreadable'),
    number: text(at('number')),
    party: text(at('party')),
    gstin: text(at('gstin').replace(/\s/g, '').toUpperCase()),
    state: text(at('state')),
    item: text(at('item')),
    description: text(at('description')),
    hsn: text(at('hsn')),
    unit: text(at('unit')),
    quantity: cell(at('quantity'), parseQuantity),
    rate: cell(at('rate'), (s) => parseRate(s.replace(/₹|\brs\b\.?/gi, ''))),
    discountPercent: discountCell(at('discountPercent')),
    discount: money('discount'),
    taxable: money('taxable'),
    gstRate: percentCell(at('gstRate')),
    igst: money('igst'),
    cgst: money('cgst'),
    sgst: money('sgst'),
    cess: money('cess'),
    lineTotal: money('lineTotal'),
    documentTotal: money('documentTotal'),
    dueDate: parseDate(at('dueDate')),
    reference: text(at('reference')),
    notes: text(at('notes')),
    phone: text(at('phone')),
    email: text(at('email')),
    address: text(at('address')),
    city: text(at('city')),
    pincode: text(at('pincode')),
    reverseCharge: /^(y|yes|true|1|rcm)$/i.test(at('reverseCharge')),
    hasTaxColumns: ['igst', 'cgst', 'sgst'].some((f) => sheet.view.columns[f] !== undefined),
  };
  // A total under the list, or a line with nothing to sell on it.
  if ([rawDate, r.number, r.party, r.item].some((v) => v !== null && /^(grand |sub ?)?totals?\b/i.test(v))) return null;
  if (r.date === null && r.number === null && r.party === null && r.item === null) return null;
  const empty = r.item === null && r.quantity === null && r.taxable === null && r.lineTotal === null && r.documentTotal === null && r.rate === null;
  return empty && r.number === null ? null : r;
}

export async function readDocumentSheets(files: SheetFile[], chosen: ImportSheetMapping[]): Promise<{ rows: DocumentRow[]; sheets: MappedSheet['view'][] }> {
  const mapped = await mapSheets(files, chosen, ['sales', 'purchases', 'skip']);
  const rows: DocumentRow[] = [];
  for (const sheet of mapped) {
    const { kind, missing } = sheet.view;
    if ((kind !== 'sales' && kind !== 'purchases') || missing.length > 0) continue;
    for (const raw of sheet.body) {
      const row = readRow(sheet, raw, kind);
      if (row) rows.push(row);
    }
  }
  return { rows, sheets: mapped.map((m) => m.view) };
}
