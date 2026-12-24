import type { ReportTableRow } from '../../report-viewer/index.js';

export interface RegisterGroupInput {
  key: string;
  label: string;
  totals: Record<string, unknown>;
}

/**
 * Lays a page of register rows out under group header rows (T-1723 D5). The server sends the rows in group
 * order and one subtotal per group over the WHOLE filtered range, so a header's figures are the group's
 * full-range subtotal (never summed here). A group that continues on the next page repeats its header.
 */
export function layoutRows<T extends Record<string, unknown>>(
  rows: readonly T[],
  idOf: (row: T) => string,
  groups: readonly RegisterGroupInput[] | undefined,
  groupKeyOf: ((row: T) => string) | undefined,
): ReportTableRow<T>[] {
  const out: ReportTableRow<T>[] = [];
  const byKey = new Map((groups ?? []).map((g) => [g.key, g] as const));
  let current: string | null = null;
  for (const row of rows) {
    if (groupKeyOf && byKey.size > 0) {
      const key = groupKeyOf(row);
      if (key !== current) {
        current = key;
        const group = byKey.get(key);
        if (group) out.push({ id: `group:${key}:${idOf(row)}`, kind: 'group', data: { ...group.totals, __groupLabel: group.label, __groupKey: key } as unknown as T });
      }
    }
    out.push({ id: idOf(row), kind: 'data', depth: groupKeyOf && byKey.size > 0 ? 1 : 0, data: row });
  }
  return out;
}
