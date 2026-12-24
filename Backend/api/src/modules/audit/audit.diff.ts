import type { AuditDiffRow } from '@books/shared';

/**
 * T-4701 D5: field-level before/after rows from an audit `summary`. Pure, no database. The same formatter feeds
 * the detail endpoint, both portals and the export, so a value reads identically everywhere.
 *
 * Shapes recognised, in order: (1) `changes: { field: { from, to } }`; (2) `before` + `after` objects (one level of
 * nesting flattened to `a.b`); (3) top-level `from` + `to`; (4) `changedFields` names with no values; (5) anything
 * else, one `value` row per top-level key (flattened one level).
 */

const MAX_TEXT = 500;
/** Keys that carry the structure itself and are never repeated as value rows. */
const STRUCTURAL_KEYS = new Set(['changedFields', 'changes', 'before', 'after']);

type Obj = Record<string, unknown>;

function isObj(value: unknown): value is Obj {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Display text for one value: primitives via `String()`, structures as compact JSON, truncated at 500 chars. */
export function displayValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  let text: string;
  if (typeof value === 'object') {
    try {
      text = JSON.stringify(value);
    } catch {
      text = String(value);
    }
  } else {
    text = String(value);
  }
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;
}

function flatten(source: Obj, skip?: ReadonlySet<string>): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const [key, value] of Object.entries(source)) {
    if (skip?.has(key)) continue;
    if (isObj(value) && Object.keys(value).length > 0) {
      for (const [inner, innerValue] of Object.entries(value)) out.set(`${key}.${inner}`, innerValue);
    } else {
      out.set(key, value);
    }
  }
  return out;
}

function row(field: string, from: unknown, to: unknown, change: AuditDiffRow['change']): AuditDiffRow {
  return { field, from: displayValue(from), to: displayValue(to), change, valuesWithheld: false };
}

function classify(from: unknown, to: unknown): AuditDiffRow['change'] {
  const hadFrom = from !== null && from !== undefined;
  const hasTo = to !== null && to !== undefined;
  if (!hadFrom && hasTo) return 'added';
  if (hadFrom && !hasTo) return 'removed';
  return 'changed';
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** Writers that record some fields by name only (personal data) list them in `changedFields`; keep those as names-only rows. */
function withNamesOnly(rows: AuditDiffRow[], summary: Obj): AuditDiffRow[] {
  if (!Array.isArray(summary.changedFields)) return rows;
  const seen = new Set(rows.map((r) => r.field));
  for (const name of summary.changedFields) {
    if (typeof name === 'string' && !seen.has(name)) {
      rows.push({ field: name, from: null, to: null, change: 'changed', valuesWithheld: true });
    }
  }
  return rows;
}

export function diffOf(summary: Record<string, unknown> | null | undefined): AuditDiffRow[] {
  if (!summary || !isObj(summary)) return [];

  // (1) changes: { field: { from, to } }, or the list form [{ key, from, to }] (settings.features_changed)
  if (isObj(summary.changes) || Array.isArray(summary.changes)) {
    const rows: AuditDiffRow[] = [];
    if (Array.isArray(summary.changes)) {
      summary.changes.forEach((item, index) => {
        if (!isObj(item)) return rows.push(row(`#${index + 1}`, null, item, 'value'));
        const label = [item.key, item.field, item.name].find((v): v is string => typeof v === 'string') ?? `#${index + 1}`;
        rows.push(row(label, item.from, item.to, classify(item.from, item.to)));
      });
    } else {
      for (const [field, pair] of Object.entries(summary.changes)) {
        if (isObj(pair) && ('from' in pair || 'to' in pair)) rows.push(row(field, pair.from, pair.to, classify(pair.from, pair.to)));
        else rows.push(row(field, null, pair, 'value'));
      }
    }
    return withNamesOnly(rows, summary);
  }

  // (2) before + after
  if (isObj(summary.before) && isObj(summary.after)) {
    const before = flatten(summary.before);
    const after = flatten(summary.after);
    const rows: AuditDiffRow[] = [];
    for (const field of new Set([...before.keys(), ...after.keys()])) {
      const from = before.get(field);
      const to = after.get(field);
      if (sameValue(from, to)) continue;
      const change = !before.has(field) ? 'added' : !after.has(field) ? 'removed' : classify(from, to);
      rows.push(row(field, from, to, change));
    }
    return withNamesOnly(rows, summary);
  }

  // (3) top-level from + to
  if ('from' in summary && 'to' in summary) {
    return [row('value', summary.from, summary.to, classify(summary.from, summary.to))];
  }

  // (4) changedFields: names only
  if (Array.isArray(summary.changedFields)) {
    return summary.changedFields
      .filter((name): name is string => typeof name === 'string')
      .map((field) => ({ field, from: null, to: null, change: 'changed' as const, valuesWithheld: true }));
  }

  // (5) anything else: one value row per top-level key
  const rows: AuditDiffRow[] = [];
  for (const [field, value] of flatten(summary, STRUCTURAL_KEYS)) rows.push(row(field, null, value, 'value'));
  return rows;
}
