import { absMoney, cellAmount, compareMoney, isPositiveMoney, sumMoney } from '../../../shared/lib/money.js';

/**
 * Partner shares while the user edits them (T-2011 D3). A preview only: the server works the amounts out again when the
 * year is closed. The rounding rule is the server's: half-up to the paisa, with the difference on the largest share.
 */
export interface ShareDraft {
  ledgerId: string | null;
  /** What is typed, for example `33.33`. */
  sharePercent: string;
}

const HUNDRED = '100.00';

/** A two-decimal amount as an exact integer (paise, or hundredths of a percent). */
const toHundredths = (amount: string): bigint => {
  const [whole = '0', fraction = ''] = absMoney(amount).split('.');
  return BigInt(`${whole}${`${fraction}00`.slice(0, 2)}`);
};

const fromHundredths = (value: bigint): string => {
  const digits = value.toString().padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
};

export const shareTotal = (shares: readonly ShareDraft[]): string => sumMoney(shares.map((s) => cellAmount(s.sharePercent)));

/** The amount of each share of `total` (its sign is ignored). While the shares do not add up to 100 each line stands alone. */
export function shareAmounts(total: string, shares: readonly ShareDraft[], nameOf: (ledgerId: string | null) => string): string[] {
  const paise = toHundredths(total);
  const percents = shares.map((s) => toHundredths(cellAmount(s.sharePercent)));
  const split = (half: bigint): bigint[] => percents.map((p) => (paise * p + half) / 10_000n);
  let amounts = split(5_000n);
  if (shareTotal(shares) !== HUNDRED) return amounts.map(fromHundredths);

  let largest = 0;
  percents.forEach((p, i) => {
    const best = percents[largest] ?? 0n;
    const name = nameOf(shares[i]?.ledgerId ?? null);
    const bestName = nameOf(shares[largest]?.ledgerId ?? null);
    if (p > best || (p === best && name.localeCompare(bestName, 'en', { sensitivity: 'base' }) < 0)) largest = i;
  });
  const settle = (list: bigint[]): bigint[] => {
    const rest = paise - list.reduce((a, b) => a + b, 0n);
    return list.map((a, i) => (i === largest ? a + rest : a));
  };
  const rounded = settle(amounts);
  amounts = rounded.some((a) => a < 0n) ? settle(split(0n)) : rounded;
  return amounts.map(fromHundredths);
}

/** Equal shares to two decimals; what is left of 100 goes to the first line. */
export function splitEqually(shares: readonly ShareDraft[]): ShareDraft[] {
  if (shares.length === 0) return [];
  const count = BigInt(shares.length);
  const each = 10_000n / count;
  const first = 10_000n - each * (count - 1n);
  return shares.map((s, i) => ({ ...s, sharePercent: fromHundredths(i === 0 ? first : each) }));
}

export type SharesProblem = 'empty' | 'ledger' | 'duplicate' | 'zero' | 'total';

/** The first thing wrong with the shares, or `null` when they can be sent. */
export function sharesProblem(shares: readonly ShareDraft[]): SharesProblem | null {
  if (shares.length === 0) return 'empty';
  if (shares.some((s) => s.ledgerId === null)) return 'ledger';
  if (new Set(shares.map((s) => s.ledgerId)).size !== shares.length) return 'duplicate';
  if (shares.some((s) => !isPositiveMoney(cellAmount(s.sharePercent)))) return 'zero';
  if (compareMoney(shareTotal(shares), HUNDRED) !== 0) return 'total';
  return null;
}
