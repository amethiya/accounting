import { addYears, endOfMonth, format, parseISO, startOfMonth, subDays, subMonths } from 'date-fns';

export const RANGE_PRESETS = ['today', 'thisMonth', 'lastMonth', 'thisFy', 'lastFy'] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number];

export interface DateRange {
  dateFrom: string;
  dateTo: string;
}

const iso = (d: Date) => format(d, 'yyyy-MM-dd');

/** The financial year containing `date`, from the company's FY start month (1-12): `{ dateFrom, dateTo }`. */
export function financialYearOf(date: string, startMonth: number): DateRange {
  const d = parseISO(date);
  const startYear = d.getMonth() + 1 >= startMonth ? d.getFullYear() : d.getFullYear() - 1;
  const start = new Date(startYear, startMonth - 1, 1);
  return { dateFrom: iso(start), dateTo: iso(subDays(addYears(start, 1), 1)) };
}

/** True when the range crosses a financial-year boundary (the presets never produce one; a hand-edited URL can). */
export function spansFinancialYears(range: DateRange, startMonth: number): boolean {
  return financialYearOf(range.dateFrom, startMonth).dateFrom !== financialYearOf(range.dateTo, startMonth).dateFrom;
}

/** Resolves a preset against `today` (an ISO date). "This FY" ends today, so a running year does not show an empty future. */
export function presetRange(preset: RangePreset, today: string, startMonth: number): DateRange {
  const now = parseISO(today);
  switch (preset) {
    case 'today':
      return { dateFrom: today, dateTo: today };
    case 'thisMonth':
      return { dateFrom: iso(startOfMonth(now)), dateTo: iso(endOfMonth(now)) };
    case 'lastMonth': {
      const last = subMonths(now, 1);
      return { dateFrom: iso(startOfMonth(last)), dateTo: iso(endOfMonth(last)) };
    }
    case 'thisFy': {
      const fy = financialYearOf(today, startMonth);
      return { dateFrom: fy.dateFrom, dateTo: today < fy.dateTo ? today : fy.dateTo };
    }
    case 'lastFy': {
      const current = financialYearOf(today, startMonth);
      return financialYearOf(iso(subDays(parseISO(current.dateFrom), 1)), startMonth);
    }
  }
}

/** Which preset (if any) the range equals, to mark it in the picker. */
export function matchPreset(range: DateRange, today: string, startMonth: number): RangePreset | null {
  return RANGE_PRESETS.find((p) => {
    const r = presetRange(p, today, startMonth);
    return r.dateFrom === range.dateFrom && r.dateTo === range.dateTo;
  }) ?? null;
}
