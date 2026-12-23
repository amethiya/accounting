import type { PosMethod } from '@books/shared';
import { Decimal } from 'decimal.js';

import { AppError } from '../../common/errors.js';

/** Pure counter arithmetic: no database, no clock. */
export interface TenderInput {
  method: PosMethod;
  amount: string;
  reference: string | null;
}
export interface Settled {
  /** What each way of paying really covers; cash is net of change. */
  tenders: TenderInput[];
  cashReceived: string | null;
  change: string;
  onAccount: string;
}

/** Splits what the customer hands over against the total. Card and UPI are exact; only cash gives change. */
export function settleTenders(total: string, tenders: readonly TenderInput[], payLater: boolean): Settled {
  const due = new Decimal(total);
  const cash = tenders.filter((t) => t.method === 'cash').reduce((s, t) => s.plus(t.amount), new Decimal(0));
  const others = tenders.filter((t) => t.method !== 'cash');
  const afterOthers = due.minus(others.reduce((s, t) => s.plus(t.amount), new Decimal(0)));
  if (afterOthers.lt(0)) throw new AppError('POS_PAYMENT_OVER');
  const cashKept = Decimal.min(cash, afterOthers);
  const left = afterOthers.minus(cashKept);
  if (left.gt(0) && !payLater) throw new AppError('POS_PAYMENT_SHORT', { amount: left.toFixed(2) });
  return {
    tenders: [...(cashKept.gt(0) ? [{ method: 'cash' as const, amount: cashKept.toFixed(2), reference: null }] : []), ...others],
    cashReceived: cash.gt(0) ? cash.toFixed(2) : null,
    change: cash.minus(cashKept).toFixed(2),
    onAccount: left.toFixed(2),
  };
}

/** True when a price, after its discount, is below what a cashier may give without approval. */
export function belowLimit(listRate: string, rate: string, discountPercent: string | null, maxPercent: string | null): boolean {
  const list = new Decimal(listRate);
  if (maxPercent === null || list.lte(0)) return false;
  const net = new Decimal(rate).times(new Decimal(100).minus(discountPercent ?? 0));
  return net.lt(list.times(new Decimal(100).minus(maxPercent)));
}
