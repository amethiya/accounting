import type { StatementCategoryRow, StatementCategorySummaryResponse, StatementCategoryTotals } from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';

import * as repo from './statement.category-summary.repository.js';

/**
 * T-2004 D2 (Q-ITR-07 A): the bank statement totalled per group the accountant assigned. Reads statement lines whether or
 * not they were posted to the books, and says how many were. The reports module is the only caller.
 */
export type CategorySummary = Pick<StatementCategorySummaryResponse, 'data' | 'sides' | 'notGrouped' | 'totals'>;

type Countable = Pick<repo.CategoryTotalsRow, 'transactions' | 'posted' | 'payments' | 'receipts'>;

function totalOf(rows: Countable[]): StatementCategoryTotals {
  const payments = rows.reduce((s, r) => s.plus(r.payments), new Decimal(0));
  const receipts = rows.reduce((s, r) => s.plus(r.receipts), new Decimal(0));
  return {
    transactions: rows.reduce((s, r) => s + r.transactions, 0),
    posted: rows.reduce((s, r) => s + r.posted, 0),
    payments: payments.toFixed(2),
    receipts: receipts.toFixed(2),
    net: receipts.minus(payments).toFixed(2),
  };
}

export async function getCategoryTotals(
  ctx: { client: PoolClient; companyId: string },
  range: { dateFrom: string; dateTo: string; bankAccountId?: string | undefined },
): Promise<CategorySummary> {
  const rows = await repo.categoryTotals(ctx.client, ctx.companyId, range);
  const data: StatementCategoryRow[] = [];
  for (const r of rows) {
    if (r.groupId === null || r.side === null) continue;
    const linkedTo = r.partyName !== null ? ({ kind: 'party', name: r.partyName } as const) : r.ledgerName !== null ? ({ kind: 'ledger', name: r.ledgerName } as const) : null;
    data.push({ groupId: r.groupId, name: r.name ?? '', side: r.side, linkedTo, ...totalOf([r]) });
  }
  data.sort(
    (a, b) =>
      a.side.localeCompare(b.side) || new Decimal(b.net).abs().comparedTo(new Decimal(a.net).abs()) || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }),
  );
  return {
    data,
    sides: { purchase: totalOf(data.filter((d) => d.side === 'purchase')), sales: totalOf(data.filter((d) => d.side === 'sales')) },
    notGrouped: totalOf(rows.filter((r) => r.groupId === null)),
    totals: totalOf(rows),
  };
}
