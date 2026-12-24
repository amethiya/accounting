import type { AuditEntryView } from '@books/shared';

type Obj = Record<string, unknown>;

const isObj = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);

export interface AuditSummaryPart {
  field: string;
  from?: string;
  to?: string;
}

const MAX_VALUE = 40;

function short(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return text.length > MAX_VALUE ? `${text.slice(0, MAX_VALUE)}…` : text;
}

/**
 * The changed fields a list row can show without a detail call (D3). The list carries the raw `summary`; this
 * reads the same shapes the server's diff does (`changes`, `before`/`after`, `changedFields`) and stops there:
 * the drawer is the full field-by-field view. Returns every part; the caller shows the first two.
 */
export function auditSummaryParts(entry: Pick<AuditEntryView, 'summary' | 'detailsHidden'>): AuditSummaryPart[] {
  const summary = entry.summary;
  if (!summary) return [];
  const parts: AuditSummaryPart[] = [];
  const changes = summary.changes;
  if (isObj(changes)) {
    for (const [field, pair] of Object.entries(changes)) {
      if (isObj(pair) && ('from' in pair || 'to' in pair)) parts.push({ field, ...optional(pair.from, pair.to) });
      else parts.push({ field, ...optional(undefined, pair) });
    }
  } else if (Array.isArray(changes)) {
    changes.forEach((item, index) => {
      if (!isObj(item)) return;
      const label = [item.key, item.field, item.name].find((v): v is string => typeof v === 'string') ?? `#${index + 1}`;
      parts.push({ field: label, ...optional(item.from, item.to) });
    });
  } else if (isObj(summary.before) && isObj(summary.after)) {
    const keys = new Set([...Object.keys(summary.before), ...Object.keys(summary.after)]);
    for (const key of keys) {
      const a = summary.before[key];
      const b = summary.after[key];
      if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) parts.push({ field: key, ...optional(a, b) });
    }
  } else if (Array.isArray(summary.changedFields)) {
    for (const name of summary.changedFields) if (typeof name === 'string') parts.push({ field: name });
  }
  return parts;
}

function optional(from: unknown, to: unknown): { from?: string; to?: string } {
  const f = short(from);
  const t = short(to);
  return { ...(f !== undefined ? { from: f } : {}), ...(t !== undefined ? { to: t } : {}) };
}
