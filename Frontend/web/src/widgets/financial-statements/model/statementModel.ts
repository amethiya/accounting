import type { FinancialStatementColumn, FinancialStatementRow } from '@books/shared';

export const MONEY_ZERO_RE = /[1-9]/;

export function isZeroMoney(amount: string | undefined): boolean {
  return !amount || !MONEY_ZERO_RE.test(amount);
}

export function isNegativeMoney(amount: string | undefined): boolean {
  return Boolean(amount && amount.trim().startsWith('-') && MONEY_ZERO_RE.test(amount));
}

export interface StatementTree {
  /** Rows to draw, in server order, honouring open and closed groups. */
  visible: FinancialStatementRow[];
  /** Ids of group rows that have children (they get a toggle). */
  parents: Set<string>;
  open: Set<string>;
}

/**
 * Which rows to draw. Only `group` rows collapse (T-1722 D4): by default the primary groups are shown and
 * everything under them is closed; `expandAll` opens every group; `toggled` flips one group away from the
 * default. Computed rows (stock, synthetic) never collapse their children, so the Profit & Loss A/c
 * block of the balance sheet always shows its Previous years and Current period lines.
 */
export function buildStatementTree(rows: readonly FinancialStatementRow[], toggled: ReadonlySet<string>, expandAll: boolean): StatementTree {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const parents = new Set<string>();
  for (const r of rows) if (r.parentId && byId.get(r.parentId)?.kind === 'group') parents.add(r.parentId);
  const open = new Set<string>();
  for (const r of rows) {
    if (r.kind !== 'group' || !parents.has(r.id)) continue;
    const isOpen = toggled.has(r.id) ? !expandAll : expandAll;
    if (isOpen) open.add(r.id);
  }
  const visible = rows.filter((r) => {
    for (let p = r.parentId; p; p = byId.get(p)?.parentId ?? null) {
      const parent = byId.get(p);
      if (parent?.kind === 'group' && !open.has(p)) return false;
    }
    return true;
  });
  return { visible, parents, open };
}

/** The month a monthly column covers, e.g. "Apr 2026"; `YYYY-MM` keys only. */
export function monthLabel(key: string, language: string): string | null {
  if (!/^\d{4}-\d{2}$/.test(key)) return null;
  const date = new Date(`${key}-01T00:00:00`);
  return date.toLocaleDateString(language === 'hi' ? 'hi-IN' : 'en-IN', { month: 'short', year: 'numeric' });
}

export type StatementColumn = FinancialStatementColumn;
