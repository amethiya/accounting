import { absMoney, compareMoney, subMoney } from '../../../shared/lib/money.js';

/** More than one rupee apart (T-1512 D4). String arithmetic only. */
export function totalsDiffer(read: string, live: string): boolean {
  return compareMoney(absMoney(subMoney(read, live)), '1.00') === 1;
}
