import type { StatementBalanceCheck } from '@books/shared';
import { Decimal } from 'decimal.js';

/**
 * Running-balance check (T-0402 *Algorithms*). Pure, `decimal.js` only.
 *
 * Rows are FLAGGED, never corrected (HANDOFF §6.3, §9.1 spirit). Both printed
 * directions are evaluated — ascending (printed = chronological) and
 * descending (printed = newest first) — and the one with fewer mismatches
 * wins; a tie keeps ascending.
 */

export interface BalanceRowInput {
  debit: string | null;
  credit: string | null;
  balance: string | null;
}

export interface BalanceCheckResult {
  /** Same length and order as the input (printed order). */
  mismatches: boolean[];
  mismatchCount: number;
  check: StatementBalanceCheck;
  direction: 'ascending' | 'descending';
}

interface Pass {
  flagged: Set<number>;
}

function walk(rows: BalanceRowInput[], order: number[], opening: Decimal | null, closing: Decimal | null): Pass {
  const flagged = new Set<number>();
  let expected: Decimal | null = opening;
  let lastWithBalance: number | null = null;

  for (const index of order) {
    const row = rows[index]!;
    const debit = row.debit === null ? new Decimal(0) : new Decimal(row.debit);
    const credit = row.credit === null ? new Decimal(0) : new Decimal(row.credit);
    if (row.balance !== null) {
      const balance = new Decimal(row.balance);
      if (expected !== null && !expected.minus(debit).plus(credit).eq(balance)) {
        flagged.add(index);
      }
      expected = balance;
      lastWithBalance = index;
    } else if (expected !== null) {
      expected = expected.minus(debit).plus(credit);
    }
  }

  if (closing !== null && expected !== null && !closing.eq(expected) && lastWithBalance !== null) {
    flagged.add(lastWithBalance);
  }
  return { flagged };
}

export function checkRunningBalance(
  rows: BalanceRowInput[],
  openingBalance: string | null,
  closingBalance: string | null,
): BalanceCheckResult {
  const opening = openingBalance === null ? null : new Decimal(openingBalance);
  const closing = closingBalance === null ? null : new Decimal(closingBalance);

  const ascendingOrder = rows.map((_, index) => index);
  const descendingOrder = [...ascendingOrder].reverse();

  const ascending = walk(rows, ascendingOrder, opening, closing);
  const descending = walk(rows, descendingOrder, opening, closing);

  const useDescending = descending.flagged.size < ascending.flagged.size;
  const chosen = useDescending ? descending : ascending;

  const withBalance = rows.filter((row) => row.balance !== null).length;
  const check: StatementBalanceCheck =
    withBalance < 2 && opening === null ? 'unavailable' : chosen.flagged.size === 0 ? 'ok' : 'mismatch';

  return {
    mismatches: rows.map((_, index) => chosen.flagged.has(index)),
    mismatchCount: chosen.flagged.size,
    check,
    direction: useDescending ? 'descending' : 'ascending',
  };
}
