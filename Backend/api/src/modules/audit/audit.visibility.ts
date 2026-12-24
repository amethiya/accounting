import type { TenancyContext } from '../../common/context.js';

/**
 * T-4701 D2 (Q-AUD-02 A, BIG): what a viewer may see of an audit entry's `summary`.
 *
 * Platform staff have no consent to read a customer's books (support access with consent is M46), so in platform
 * scope an entry that belongs to a company shows its metadata only: the summary shrinks to `{ changedFields }`
 * (field names, when the writer recorded them) and `detailsHidden` is true. This applies to every platform role,
 * super admin included. Platform-, partner- and firm-level entries, and every entry read from inside the owning
 * company, are shown in full. List, detail and export all call this one function, so it is cheap to change.
 */

export interface VisibleSummary {
  summary: Record<string, unknown> | null;
  detailsHidden: boolean;
}

interface RowLike {
  companyId: string | null;
  summary: Record<string, unknown> | null;
}

export function visibleSummary(row: RowLike, tenancy: Pick<TenancyContext, 'scopeType'>): VisibleSummary {
  if (tenancy.scopeType !== 'platform' || row.companyId === null) {
    return { summary: row.summary, detailsHidden: false };
  }
  const original = row.summary;
  const names: string[] = [];
  const add = (name: unknown): void => {
    if (typeof name === 'string' && !names.includes(name)) names.push(name);
  };
  if (original && Array.isArray(original.changedFields)) original.changedFields.forEach(add);
  // A `changes` map or list also names its fields; the names are kept, the values are not.
  const changes = original?.changes;
  if (Array.isArray(changes)) {
    changes.forEach((c) => add(c && typeof c === 'object' ? ((c as Record<string, unknown>).key ?? (c as Record<string, unknown>).field) : undefined));
  } else if (changes && typeof changes === 'object') {
    Object.keys(changes).forEach(add);
  }
  return { summary: names.length > 0 ? { changedFields: names } : {}, detailsHidden: true };
}
