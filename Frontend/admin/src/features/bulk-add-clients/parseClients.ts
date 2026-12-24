import { INDIAN_STATES } from '@books/shared';
import type { BulkClientsBody } from '@books/shared';

export type ClientRow = BulkClientsBody['rows'][number];
type Field = keyof ClientRow;

/** Column order when the first line is not a header. */
const DEFAULT_ORDER: Field[] = ['name', 'gstin', 'pan', 'stateCode', 'legalName'];

const HEADERS: Record<string, Field> = {
  name: 'name',
  client: 'name',
  clientname: 'name',
  company: 'name',
  companyname: 'name',
  businessname: 'name',
  tradename: 'name',
  legalname: 'legalName',
  gstin: 'gstin',
  gst: 'gstin',
  gstno: 'gstin',
  gstnumber: 'gstin',
  gstinno: 'gstin',
  pan: 'pan',
  panno: 'pan',
  pannumber: 'pan',
  state: 'stateCode',
  statecode: 'stateCode',
};
const headerField = (cell: string): Field | undefined => HEADERS[cell.toLowerCase().replace(/[^a-z0-9]/g, '')];

const STATE_BY_NAME = new Map(INDIAN_STATES.map((state) => [state.name.toLowerCase(), state.code]));

/** Splits text into cells: quoted cells may hold the separator, line breaks and doubled quotes. */
function splitCells(text: string, separator: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => {
    row.push(cell.trim());
    cell = '';
  };
  const endRow = () => {
    endCell();
    if (row.some((value) => value !== '')) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (char === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (char === separator) endCell();
    else if (char === '\n') endRow();
    else if (char !== '\r') cell += char;
  }
  endRow();
  return rows;
}

/**
 * Reads clients from cells copied out of a spreadsheet (tab-separated) or a CSV file. A first line of known column names
 * sets the order, and columns with other names are ignored; without one the order is name, GSTIN, PAN, state, legal name.
 */
export function parseClients(input: string): ClientRow[] {
  const text = input.replace(/^\uFEFF/, '');
  const firstLine = text.split('\n').find((line) => line.trim() !== '') ?? '';
  const separator = firstLine.includes('\t') ? '\t' : firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',';
  const cells = splitCells(text, separator);
  const header = cells[0]?.map(headerField) ?? [];
  const hasHeader = header.includes('name');
  const order: (Field | undefined)[] = hasHeader ? header : DEFAULT_ORDER;

  return (hasHeader ? cells.slice(1) : cells).map((values) => {
    const row: ClientRow = { name: '', legalName: '', gstin: '', pan: '', stateCode: '' };
    order.forEach((field, column) => {
      if (field && row[field] === '') row[field] = values[column] ?? '';
    });
    row.stateCode = STATE_BY_NAME.get(row.stateCode.toLowerCase()) ?? row.stateCode;
    return row;
  });
}
