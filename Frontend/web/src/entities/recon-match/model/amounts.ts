import { isPositiveMoney } from "../../../shared/lib/money.js";

/** Reconciliation amounts are signed strings, money in positive (T-1601). */
export const isMoneyOut = (amount: string): boolean => amount.startsWith("-");

/** The magnitude of a signed amount string. */
export const magnitude = (amount: string): string =>
  isMoneyOut(amount) ? amount.slice(1) : amount;

export const hasValue = (amount: string): boolean =>
  isPositiveMoney(magnitude(amount));
