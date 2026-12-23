import { Decimal } from 'decimal.js';
import { randomInt } from 'node:crypto';

/** Refer and earn: the parts that need no database. */

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function newReferralCode(): string {
  return Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
}

/** How much of a bill the credit pays: never more than the bill, never more than there is. */
export function creditForBill(balance: string, total: string): string {
  return Decimal.max(0, Decimal.min(balance, total)).toFixed(2);
}

/** Enough for the one who shared the code to recognise, not enough to tell them who somebody else is. */
export function shortName(name: string): string {
  return `${[...name.trim()].slice(0, 3).join('')}•••`;
}
