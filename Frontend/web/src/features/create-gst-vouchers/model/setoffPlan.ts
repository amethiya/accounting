import { GSTR3B_HEADS } from '@books/shared';
import type { Gstr3bView } from '@books/shared';

import { isPositiveMoney, sumMoney } from '../../../shared/lib/money.js';

export type GstHeadKey = (typeof GSTR3B_HEADS)[number];
export type PlannedLineKind = 'output' | 'rcm' | 'input' | 'cash';

export interface PlannedLine {
  kind: PlannedLineKind;
  head: GstHeadKey | null;
  debit: string;
  credit: string;
}

const positive = (v: string): string => (isPositiveMoney(v) ? v : '0.00');

/**
 * The set-off journal the server will draft (T-1909 D1), rebuilt from the 3B view so the user sees the lines before creating it:
 * output tax and reverse-charge tax debited, the credit used credited to the Input ledgers, the cash payable credited to the
 * GST payable ledger. Zero lines are left out. Decimal-string arithmetic only; the server is the authority.
 */
export function planSetoffLines(t61: Gstr3bView['t61']): PlannedLine[] {
  const lines: PlannedLine[] = [];
  for (const head of GSTR3B_HEADS) {
    lines.push({ kind: 'output', head, debit: positive(t61.liability.other[head]), credit: '0.00' });
    lines.push({ kind: 'rcm', head, debit: positive(t61.liability.rcm[head]), credit: '0.00' });
  }
  for (const head of GSTR3B_HEADS) {
    const used = sumMoney(t61.utilisation.filter((u) => u.from === head).map((u) => positive(u.amount)));
    lines.push({ kind: 'input', head, debit: '0.00', credit: used });
  }
  lines.push({ kind: 'cash', head: null, debit: '0.00', credit: positive(t61.cashPayable.total) });
  return lines.filter((l) => isPositiveMoney(l.debit) || isPositiveMoney(l.credit));
}
