import type { StockSpeed } from '@books/shared';
import { Decimal } from 'decimal.js';

/** T-6702: how fast one item moves. Pure arithmetic, so the rule can be read and tested on its own. */
export interface SpeedInput {
  outward: string;
  closing: string;
  days: number;
  fastDays: number;
  slowDays: number;
}

export function speedOf({ outward, closing, days, fastDays, slowDays }: SpeedInput): { perDay: string; daysLeft: number | null; speed: StockSpeed } {
  const out = new Decimal(outward);
  if (out.lte(0) || days < 1) return { perDay: '0.0000', daysLeft: null, speed: 'not_moving' };
  // Days left is worked out from the exact pace; only the figure shown is rounded.
  const daysLeft = Decimal.max(closing, 0).times(days).div(out).floor().toNumber();
  return { perDay: out.div(days).toFixed(4), daysLeft, speed: daysLeft <= fastDays ? 'fast' : daysLeft > slowDays ? 'slow' : 'normal' };
}
