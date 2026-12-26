import type { YardChargeBasis } from '@books/shared';
import { Decimal } from 'decimal.js';

export interface Load {
  bags: number;
  /** kg */
  weight: Decimal.Value;
  goods: Decimal.Value;
}
const paise = (v: Decimal): Decimal => v.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/** What a weight fetches at a rate quoted for so many kilograms. */
export const goodsValue = (weight: Decimal.Value, rate: Decimal.Value, ratePerKg: number): Decimal => paise(new Decimal(weight).times(rate).div(ratePerKg));

/** One charge on one bill. A quintal is 100 kg. */
export function chargeAmount(basis: YardChargeBasis, rate: Decimal.Value, load: Load): Decimal {
  if (basis === 'percent') return paise(new Decimal(load.goods).times(rate).div(100));
  if (basis === 'per_bag') return paise(new Decimal(rate).times(load.bags));
  if (basis === 'per_quintal') return paise(new Decimal(load.weight).div(100).times(rate));
  return paise(new Decimal(rate));
}
