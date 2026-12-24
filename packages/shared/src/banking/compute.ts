import { Decimal } from 'decimal.js';

import type { AllocationEffect, AllocationTargetType, SettlementStatus } from './common.js';

/**
 * Banking arithmetic (T-1601 D12, D13): one implementation for the API and the web. Pure: no I/O, no
 * clock, no globals. Money goes in and out as decimal strings; `decimal.js` only, never `Number()` on money
 * (HANDOFF section 9.7). Amounts are exact at 2 dp; `toFixed(2)` formats, it does not round away data.
 *
 * Worked examples (Company A demo, see T-1601): INV-A 10,000.00 and INV-B 5,900.00 for Sharma Traders.
 *   B1 receipt 12,000.00 allocates INV-A 10,000.00 and INV-B 2,000.00 (`allocateOldestFirst`, remainder 0.00).
 *   Credit note 1,000.00 on INV-A: balance = 10000 - 1000 - 10000 = -1000.00 (credit).
 *   B3 refund 1,000.00: balance = 10000 - 1000 - 10000 + 1000 = 0.00 (paid).
 *   B6 BRS: 30750.00 - 0 + 1000.00 + 150.00 - 0 = 31900.00 = the statement closing; difference 0.00.
 */

const fmt = (d: Decimal): string => d.toFixed(2);
const D = (v: string): Decimal => new Decimal(v);

export interface TargetBalanceInput {
  /** What the target's voucher posted to the party's ledger (grand total). */
  partyAmount: string;
  /** Posted credit notes (invoice) or debit notes (bill) linked to the target. */
  adjustments: string;
  /** Live allocations of posted documents, effect `settle`. */
  settled: string;
  /** Live allocations of posted documents, effect `refund`. */
  refunded: string;
}

/** D5: `balance = partyAmount - adjustments - settled + refunded`. A negative balance is a credit (refund due). */
export function computeTargetBalance(input: TargetBalanceInput): string {
  return fmt(D(input.partyAmount).minus(D(input.adjustments)).minus(D(input.settled)).plus(D(input.refunded)));
}

/** D5 status: unpaid, partly paid, paid, or credit (balance below zero). */
export function settlementStatusOf(input: TargetBalanceInput): SettlementStatus {
  const base = D(input.partyAmount).minus(D(input.adjustments));
  const balance = D(computeTargetBalance(input));
  if (balance.isNegative()) return 'credit';
  if (balance.isZero()) return 'paid';
  return balance.gte(base) ? 'unpaid' : 'partly_paid';
}

/** The direction a new allocation takes: a negative balance is refunded, otherwise settled (Q-BNK-12 A). */
export function allocationEffectFor(balance: string): AllocationEffect {
  return D(balance).isNegative() ? 'refund' : 'settle';
}

export interface OpenItemForAllocation {
  targetType: AllocationTargetType;
  targetId: string;
  number: string;
  date: string;
  dueDate?: string | null;
  balance: string;
}

export interface OldestFirstResult {
  allocations: { targetType: AllocationTargetType; targetId: string; amount: string }[];
  remainder: string;
}

/**
 * D12: fills items by `dueDate ?? date`, then number, never above an item's balance. Items with a balance
 * of zero or below are skipped. Returns the allocations and what is left over (the on-account amount).
 */
export function allocateOldestFirst(amount: string, openItems: readonly OpenItemForAllocation[]): OldestFirstResult {
  let left = D(amount);
  const ordered = [...openItems].sort((a, b) => {
    const ka = a.dueDate ?? a.date;
    const kb = b.dueDate ?? b.date;
    if (ka !== kb) return ka < kb ? -1 : 1;
    const byNumber = a.number.localeCompare(b.number, 'en', { numeric: true });
    if (byNumber !== 0) return byNumber;
    return a.targetId < b.targetId ? -1 : a.targetId > b.targetId ? 1 : 0;
  });
  const allocations: OldestFirstResult['allocations'] = [];
  for (const item of ordered) {
    if (left.lte(0)) break;
    const balance = D(item.balance);
    if (balance.lte(0)) continue;
    const take = Decimal.min(left, balance);
    allocations.push({ targetType: item.targetType, targetId: item.targetId, amount: fmt(take) });
    left = left.minus(take);
  }
  return { allocations, remainder: fmt(left) };
}

/** Net effect of a voucher on a bank ledger, money in positive: debit minus credit. */
export function signedBookAmount(debit: string, credit: string): string {
  return fmt(D(debit).minus(D(credit)));
}

export interface BrsInput {
  /** Cash-book balance, Dr positive. */
  bookBalance: string;
  /** Unreconciled book receipts (positive magnitude): deposits not yet credited by the bank. */
  unreconciledBookIn: string;
  /** Unreconciled book payments (positive magnitude): cheques not yet presented. */
  unreconciledBookOut: string;
  /** Unreconciled statement credits not in the books. */
  statementOnlyIn: string;
  /** Unreconciled statement debits not in the books. */
  statementOnlyOut: string;
  /** The bank's closing balance, or null when unknown. */
  statementClosing: string | null;
}

export interface BrsResult {
  bookBalance: string;
  addChequesNotPresented: string;
  lessDepositsNotCredited: string;
  addBankCreditsNotInBooks: string;
  lessBankDebitsNotInBooks: string;
  computedBankBalance: string;
  statementClosing: string | null;
  difference: string | null;
}

/**
 * D13: `computedBankBalance = bookBalance - unreconciledBookIn + unreconciledBookOut + statementOnlyIn -
 * statementOnlyOut`; `difference = statementClosing - computedBankBalance` (null when the closing is unknown).
 */
export function computeBrs(input: BrsInput): BrsResult {
  const computed = D(input.bookBalance)
    .minus(D(input.unreconciledBookIn))
    .plus(D(input.unreconciledBookOut))
    .plus(D(input.statementOnlyIn))
    .minus(D(input.statementOnlyOut));
  return {
    bookBalance: fmt(D(input.bookBalance)),
    addChequesNotPresented: fmt(D(input.unreconciledBookOut)),
    lessDepositsNotCredited: fmt(D(input.unreconciledBookIn)),
    addBankCreditsNotInBooks: fmt(D(input.statementOnlyIn)),
    lessBankDebitsNotInBooks: fmt(D(input.statementOnlyOut)),
    computedBankBalance: fmt(computed),
    statementClosing: input.statementClosing === null ? null : fmt(D(input.statementClosing)),
    difference: input.statementClosing === null ? null : fmt(D(input.statementClosing).minus(computed)),
  };
}
