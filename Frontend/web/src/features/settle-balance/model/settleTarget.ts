import type { SettlePrefill } from '@books/shared';

import { compareMoney, completeTypedAmount, isPositiveMoney, normalizeDecimalInput } from '../../../shared/lib/money.js';

/** The two document kinds that can be settled with a note or a journal (T-4214). A payable expense has no note to make, so it is not offered. */
export type SettleTargetType = 'sales_invoice' | 'purchase_bill';

/** What the dialog needs to know about the document it settles. */
export interface SettleTarget {
  targetType: SettleTargetType;
  id: string;
  /** Null for a document without a number (never the case for a posted one). */
  number: string | null;
  party: { id: string; name: string };
  /** The server's balance, a decimal string. */
  balance: string;
}

/** The permission that offers the button: the owning module's create key (fail-closed, the server enforces it too). */
export const SETTLE_CREATE_KEY: Record<SettleTargetType, string> = { sales_invoice: 'sales.create', purchase_bill: 'purchase.create' };

export type SettleAmountProblem = 'required' | 'tooLarge';

/**
 * Checks the typed amount against the balance with string maths only (no `Number`). Returns the canonical amount, or the problem
 * to show. The server checks again and wins.
 */
export function checkSettleAmount(raw: string, balance: string): { amount: string; problem: null } | { amount: null; problem: SettleAmountProblem } {
  const amount = normalizeDecimalInput(completeTypedAmount(raw), 2);
  if (amount === null || !isPositiveMoney(amount)) return { amount: null, problem: 'required' };
  if (compareMoney(amount, balance) === 1) return { amount: null, problem: 'tooLarge' };
  return { amount, problem: null };
}

/** The ledger a write-off usually goes to: the nature the difference belongs to and the name to suggest when the company has one. */
export const SETTLE_LEDGER: Record<SettleTargetType, { nature: 'expense' | 'income'; suggest: RegExp; suggestLabel: string }> = {
  sales_invoice: { nature: 'expense', suggest: /discount\s+allowed/i, suggestLabel: 'Discount Allowed' },
  purchase_bill: { nature: 'income', suggest: /discount\s+received/i, suggestLabel: 'Discount Received' },
};

/** What a note page keeps from the create answer so it can say how the settle amount was met. */
export type SettleArrival = NonNullable<SettlePrefill>;

/** True when the split could not hit the amount to the paisa (the difference is not zero). */
export function hasRoundingDifference(settle: SettleArrival | null | undefined): boolean {
  return Boolean(settle) && /[1-9]/.test(settle?.difference ?? '0');
}
