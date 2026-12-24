import type { FirmFeeFrequency } from './contracts.js';

/** T-5802 - which months a client's fee is billed in. Months are `YYYY-MM`; nothing here reads the clock. */

const STEP: Record<FirmFeeFrequency, number> = { monthly: 1, quarterly: 3, yearly: 12 };
const indexOf = (month: string): number => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
const monthOf = (index: number): string => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;

export const addMonths = (month: string, by: number): string => monthOf(indexOf(month) + by);

export interface FeeSchedule {
  frequency: FirmFeeFrequency;
  startMonth: string;
  endMonth: string | null;
}

/**
 * The period billed in `month`, or null when nothing is due then. A quarterly or yearly fee is billed in the first month
 * of each period, counted from the month the fee starts.
 */
export function feePeriodIn(fee: FeeSchedule, month: string): { from: string; to: string } | null {
  const since = indexOf(month) - indexOf(fee.startMonth);
  const step = STEP[fee.frequency];
  if (since < 0 || since % step !== 0 || (fee.endMonth !== null && month > fee.endMonth)) return null;
  const last = addMonths(month, step - 1);
  const lastDay = new Date(Date.UTC(Number(last.slice(0, 4)), Number(last.slice(5, 7)), 0)).getUTCDate();
  return { from: `${month}-01`, to: `${last}-${lastDay}` };
}
