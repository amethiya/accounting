import type { Gstr1HsnRow } from '@books/shared';

export type HsnSplitFilter = 'all' | 'b2b' | 'b2c';

/** HSN rows for the toggle and the prefix filter. */
export function filterHsnRows(rows: Gstr1HsnRow[], split: HsnSplitFilter, prefix: string): Gstr1HsnRow[] {
  const p = prefix.trim();
  return rows.filter((r) => (split === 'all' || r.split === split) && (p === '' || r.hsn.startsWith(p)));
}
