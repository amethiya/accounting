import type { ReviewFieldKind, ReviewSnapshot } from '@books/shared';

/** One value as the snapshot carries it: the raw value plus an optional render-ready display. */
export interface DiffCell {
  value: string | null;
  display: string | null;
}

export interface FieldChange {
  key: string;
  labelKey: string;
  kind: ReviewFieldKind;
  before: DiffCell | null;
  after: DiffCell | null;
}

export type RowStatus = 'added' | 'removed' | 'changed';

export interface RowChange {
  rowKey: string;
  status: RowStatus;
  before: Record<string, DiffCell> | null;
  after: Record<string, DiffCell> | null;
  /** Columns whose value differs (all of them for an added or removed row). */
  changedColumns: string[];
}

export interface TableChange {
  key: string;
  labelKey: string;
  columns: { key: string; labelKey: string; kind: ReviewFieldKind }[];
  rows: RowChange[];
}

export interface TotalChange {
  key: string;
  labelKey: string;
  before: string | null;
  after: string | null;
}

export interface SnapshotDiff {
  fields: FieldChange[];
  tables: TableChange[];
  totals: TotalChange[];
  empty: boolean;
}

const cellOf = (c: { value: string | null; display?: string | null | undefined } | undefined): DiffCell | null =>
  c ? { value: c.value, display: c.display ?? null } : null;

const same = (a: DiffCell | null, b: DiffCell | null): boolean =>
  (a?.value ?? null) === (b?.value ?? null) && (a?.display ?? null) === (b?.display ?? null);

/**
 * A generic before/after over two review snapshots (T-1005 D3): changed fields, table rows added,
 * removed or changed (matched by row key, never by position), and changed totals. Values are
 * compared as the strings they are, so money is never parsed. Unchanged parts are left out.
 * Document types add nothing here: any snapshot in the shared shape diffs.
 */
export function diffSnapshots(before: ReviewSnapshot | null, after: ReviewSnapshot | null): SnapshotDiff {
  const fields: FieldChange[] = [];
  const beforeFields = new Map((before?.fields ?? []).map((f) => [f.key, f]));
  const afterFields = new Map((after?.fields ?? []).map((f) => [f.key, f]));
  for (const key of unionKeys([...beforeFields.keys()], [...afterFields.keys()])) {
    const b = beforeFields.get(key);
    const a = afterFields.get(key);
    const bc = cellOf(b);
    const ac = cellOf(a);
    if (same(bc, ac)) continue;
    const ref = a ?? b;
    if (!ref) continue;
    fields.push({ key, labelKey: ref.labelKey, kind: ref.kind, before: bc, after: ac });
  }

  const tables: TableChange[] = [];
  const beforeTables = new Map((before?.tables ?? []).map((t) => [t.key, t]));
  const afterTables = new Map((after?.tables ?? []).map((t) => [t.key, t]));
  for (const key of unionKeys([...beforeTables.keys()], [...afterTables.keys()])) {
    const bt = beforeTables.get(key);
    const at = afterTables.get(key);
    const ref = at ?? bt;
    if (!ref) continue;
    const beforeRows = new Map((bt?.rows ?? []).map((r) => [r.key, r]));
    const afterRows = new Map((at?.rows ?? []).map((r) => [r.key, r]));
    const columnKeys = ref.columns.map((c) => c.key);
    const rows: RowChange[] = [];
    for (const rowKey of unionKeys([...beforeRows.keys()], [...afterRows.keys()])) {
      const br = beforeRows.get(rowKey);
      const ar = afterRows.get(rowKey);
      const beforeCells = br ? mapCells(br.cells) : null;
      const afterCells = ar ? mapCells(ar.cells) : null;
      if (!br && afterCells) rows.push({ rowKey, status: 'added', before: null, after: afterCells, changedColumns: columnKeys });
      else if (br && !ar && beforeCells) rows.push({ rowKey, status: 'removed', before: beforeCells, after: null, changedColumns: columnKeys });
      else if (beforeCells && afterCells) {
        const changedColumns = columnKeys.filter((c) => !same(beforeCells[c] ?? null, afterCells[c] ?? null));
        if (changedColumns.length > 0) rows.push({ rowKey, status: 'changed', before: beforeCells, after: afterCells, changedColumns });
      }
    }
    if (rows.length > 0) tables.push({ key, labelKey: ref.labelKey, columns: ref.columns, rows });
  }

  const totals: TotalChange[] = [];
  const beforeTotals = new Map((before?.totals ?? []).map((t) => [t.key, t]));
  const afterTotals = new Map((after?.totals ?? []).map((t) => [t.key, t]));
  for (const key of unionKeys([...beforeTotals.keys()], [...afterTotals.keys()])) {
    const b = beforeTotals.get(key);
    const a = afterTotals.get(key);
    if ((b?.value ?? null) === (a?.value ?? null)) continue;
    const ref = a ?? b;
    if (ref) totals.push({ key, labelKey: ref.labelKey, before: b?.value ?? null, after: a?.value ?? null });
  }

  return { fields, tables, totals, empty: fields.length === 0 && tables.length === 0 && totals.length === 0 };
}

function mapCells(cells: Record<string, { value: string | null; display?: string | null | undefined }>): Record<string, DiffCell> {
  const out: Record<string, DiffCell> = {};
  for (const [k, v] of Object.entries(cells)) out[k] = { value: v.value, display: v.display ?? null };
  return out;
}

/** Keys of both sides, the "after" order first so the diff reads like the document. */
function unionKeys(before: string[], after: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const k of [...after, ...before]) {
    if (!seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  }
  return out;
}
