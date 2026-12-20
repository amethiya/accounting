import type { CashFlowRow } from '@books/shared';

import { absMoney, formatMoney } from '../../../shared/lib/money.js';

const NON_ZERO = /[1-9]/;

export function isNegative(amount: string): boolean {
  return amount.trim().startsWith('-') && NON_ZERO.test(amount);
}

export function isZero(amount: string): boolean {
  return !NON_ZERO.test(amount);
}

/** Statement style: Indian grouping, no currency symbol (the header says rupees), outflows in brackets. Never via `Number`. */
export function statementAmount(amount: string): string {
  const body = formatMoney(absMoney(amount)).replace('₹', '');
  return isNegative(amount) ? `(${body})` : body;
}

export interface RowTree {
  visible: CashFlowRow[];
  /** Group rows that have ledger rows under them (they get a toggle). */
  parents: Set<string>;
  open: Set<string>;
}

/** Which rows to draw: groups with children are closed unless opened (URL toggles flip the default, `expandAll` opens all). */
export function buildRowTree(rows: readonly CashFlowRow[], toggled: ReadonlySet<string>, expandAll: boolean): RowTree {
  const parents = new Set<string>();
  for (const r of rows) if (r.parentId) parents.add(r.parentId);
  const open = new Set<string>();
  for (const r of rows) {
    if (r.kind !== 'group' || !parents.has(r.id)) continue;
    if (toggled.has(r.id) ? !expandAll : expandAll) open.add(r.id);
  }
  const visible = rows.filter((r) => !r.parentId || open.has(r.parentId));
  return { visible, parents, open };
}
