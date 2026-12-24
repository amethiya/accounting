import type { GroupReportFigures, GroupReportRow } from '@books/shared';
import { Decimal } from 'decimal.js';

import { LEDGER_GROUP_DEFAULTS } from '../../db/seeds/masters-defaults.js';

/**
 * M25 - the arithmetic of a combined statement. No database here. Companies share the standard account groups, found by
 * system key because a company may rename them; a company's own groups are matched by name under the same parent.
 */
const ZERO = new Decimal(0);

/** One row of a single company's statement: a group, or a computed line such as closing stock. */
export interface SourceRow {
  id: string;
  parentId: string | null;
  name: string;
  labelKey?: string | undefined;
  /** Signed on the section's natural side. */
  amount: Decimal.Value;
}

export interface SourceSection {
  rows: SourceRow[];
  /** The company's own id of each standard group to its system key. */
  systemKeyOf: ReadonlyMap<string, string>;
}

interface StandardAccount {
  key: string;
  name: string;
  nature: 'asset' | 'liability' | 'income' | 'expense';
  parentKey: string | null;
}

const keyByName = new Map<string, string>(LEDGER_GROUP_DEFAULTS.map((g) => [g.name, g.systemKey]));
export const STANDARD_ACCOUNTS: ReadonlyMap<string, StandardAccount> = new Map(
  LEDGER_GROUP_DEFAULTS.map((g) => [
    g.systemKey as string,
    { key: g.systemKey, name: g.name, nature: g.nature, parentKey: g.parentName === null ? null : (keyByName.get(g.parentName) ?? null) },
  ]),
);

interface Node {
  key: string;
  name: string;
  labelKey?: string | undefined;
  parentKey: string | null;
  amounts: Decimal[];
  adjustment: Decimal;
}

const sum = (values: Iterable<Decimal>): Decimal => {
  let total = ZERO;
  for (const v of values) total = total.plus(v);
  return total;
};

export function figures(amounts: Decimal[], adjustment: Decimal): GroupReportFigures {
  return { amounts: amounts.map((a) => a.toFixed(2)), adjustment: adjustment.toFixed(2), total: sum(amounts).plus(adjustment).toFixed(2) };
}

export interface CombinedSection {
  rows: GroupReportRow[];
  amounts: Decimal[];
  adjustment: Decimal;
}

/** `adjustments`: signed on the section's natural side, by standard account key; each also counts in the groups above it. */
export function combineSection(sources: SourceSection[], adjustments: ReadonlyMap<string, Decimal>): CombinedSection {
  const nodes = new Map<string, Node>();
  const children = new Map<string | null, string[]>();
  const node = (key: string, parentKey: string | null, name: string, labelKey?: string): Node => {
    let n = nodes.get(key);
    if (!n) {
      n = { key, name, labelKey, parentKey, amounts: sources.map(() => ZERO), adjustment: ZERO };
      nodes.set(key, n);
      children.set(parentKey, [...(children.get(parentKey) ?? []), key]);
    }
    return n;
  };

  sources.forEach((source, column) => {
    const keyOf = new Map<string, string>();
    for (const row of source.rows) {
      const parentKey = row.parentId === null ? null : (keyOf.get(row.parentId) ?? null);
      const systemKey = source.systemKeyOf.get(row.id);
      const key = systemKey ?? (row.labelKey ? row.id : `${parentKey ?? ''}/${row.name.trim().toLowerCase()}`);
      keyOf.set(row.id, key);
      const n = node(key, parentKey, systemKey ? (STANDARD_ACCOUNTS.get(systemKey)?.name ?? row.name) : row.name, row.labelKey);
      n.amounts[column] = (n.amounts[column] ?? ZERO).plus(row.amount);
    }
  });

  /** The row an adjustment lands on, made if no company has a figure there. */
  const standardNode = (key: string): Node | null => {
    const existing = nodes.get(key);
    if (existing) return existing;
    const account = STANDARD_ACCOUNTS.get(key);
    if (!account) return null;
    if (account.parentKey !== null) standardNode(account.parentKey);
    return node(key, account.parentKey, account.name);
  };
  for (const [key, amount] of adjustments) {
    if (amount.isZero()) continue;
    let n: Node | null = standardNode(key);
    while (n) {
      n.adjustment = n.adjustment.plus(amount);
      n = n.parentKey === null ? null : (nodes.get(n.parentKey) ?? null);
    }
  }

  const rows: GroupReportRow[] = [];
  const walk = (key: string, depth: number): void => {
    const n = nodes.get(key)!;
    if (n.amounts.some((a) => !a.isZero()) || !n.adjustment.isZero()) {
      rows.push({ key, name: n.name, ...(n.labelKey ? { labelKey: n.labelKey } : {}), depth, ...figures(n.amounts, n.adjustment) });
    }
    for (const child of children.get(key) ?? []) walk(child, depth + 1);
  };
  const roots = children.get(null) ?? [];
  for (const root of roots) walk(root, 0);
  const top = roots.map((key) => nodes.get(key)!);
  return { rows, amounts: sources.map((_, i) => sum(top.map((n) => n.amounts[i] ?? ZERO))), adjustment: sum(top.map((n) => n.adjustment)) };
}

/** Debits and credits of the top-level rows, per column: the two totals of a trial balance. */
export function debitCreditTotals(section: CombinedSection): { debit: GroupReportFigures; credit: GroupReportFigures } {
  const top = section.rows.filter((r) => r.depth === 0);
  const side = (pick: (v: Decimal) => Decimal): GroupReportFigures => {
    const column = (values: string[]): string => sum(values.map((v) => pick(new Decimal(v)))).toFixed(2);
    return {
      amounts: section.amounts.map((_, i) => column(top.map((r) => r.amounts[i] ?? '0'))),
      adjustment: column(top.map((r) => r.adjustment)),
      total: column(top.map((r) => r.total)),
    };
  };
  return { debit: side((v) => (v.isPositive() ? v : ZERO)), credit: side((v) => (v.isNegative() ? v.abs() : ZERO)) };
}
