import type { LotPick } from '@books/shared';

import { lotsTotal } from '../../../shared/lib/lots.js';
import { compareMoney, isPositiveMoney, normalizeDecimalInput } from '../../../shared/lib/money.js';

/** One batch row while it is being typed. */
export interface LotRow {
  code: string;
  expiryOn: string;
  quantity: string;
}
export const newLotRow = (quantity = ''): LotRow => ({ code: '', expiryOn: '', quantity });
export const rowsFromLots = (lots: readonly LotPick[]): LotRow[] => lots.map((l) => ({ code: l.code, expiryOn: l.expiryOn ?? '', quantity: l.quantity }));

/** What is wrong with the rows; the words are under `common:lots.problem`. */
export type LotProblem = 'code' | 'quantity' | 'expiry' | 'twice' | 'tooMany';

/** The rows as the server takes them. A row left empty is ignored; `limit` is the line's quantity, when it has one. */
export function lotsFromRows(rows: readonly LotRow[], { tracksExpiry, limit }: { tracksExpiry: boolean; limit?: string | undefined }): { lots: LotPick[]; problem: LotProblem | null } {
  const used = rows.filter((r) => r.code.trim() !== '' || r.quantity.trim() !== '');
  const lots: LotPick[] = [];
  const seen = new Set<string>();
  for (const row of used) {
    const code = row.code.trim();
    const quantity = normalizeDecimalInput(row.quantity, 4);
    if (code === '') return { lots: [], problem: 'code' };
    if (quantity === null || !isPositiveMoney(quantity) || quantity.startsWith('-')) return { lots: [], problem: 'quantity' };
    if (tracksExpiry && row.expiryOn === '') return { lots: [], problem: 'expiry' };
    if (seen.has(code.toLowerCase())) return { lots: [], problem: 'twice' };
    seen.add(code.toLowerCase());
    lots.push({ code, quantity, ...(row.expiryOn ? { expiryOn: row.expiryOn } : {}) });
  }
  return { lots, problem: isMoreThan(lots, limit) ? 'tooMany' : null };
}

/** Whether the batches add up to more than the line they are on. */
export function isMoreThan(lots: readonly LotPick[], limit: string | undefined): boolean {
  const line = limit ? normalizeDecimalInput(limit, 4) : null;
  return line !== null && compareMoney(lotsTotal(lots), line) === 1;
}

/** Serial numbers typed or scanned one per line (commas work too), each once. */
export const splitSerials = (text: string): string[] => [...new Map(text.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean).map((s) => [s.toLowerCase(), s])).values()];
