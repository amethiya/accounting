import { z } from 'zod';

/**
 * T-1901 D6: the one GST return period contract. `YYYY-MM` is a calendar month; `YYYY-Qn` is a quarter where `YYYY`
 * is the FINANCIAL-YEAR START year and Q1 = Apr-Jun (`2026-Q2` = Jul-Sep 2026, `2026-Q4` = Jan-Mar 2027).
 */
export const GST_RETURN_TYPES = ['gstr1', 'gstr3b'] as const;
export type GstReturnType = (typeof GST_RETURN_TYPES)[number];

/** GST began on 1 July 2017: no return period starts before this month. */
export const GST_FIRST_PERIOD = '2017-07';

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const QUARTER_RE = /^(\d{4})-Q([1-4])$/;

export const gstPeriod = z.string().refine((value) => MONTH_RE.test(value) || QUARTER_RE.test(value), {
  message: 'must be YYYY-MM or YYYY-Qn',
});
export type GstPeriod = z.infer<typeof gstPeriod>;

export interface GstPeriodRange {
  kind: 'month' | 'quarter';
  /** First day, `YYYY-MM-DD`. */
  from: string;
  /** Last day, `YYYY-MM-DD`. */
  to: string;
  /** Every month in the period, `YYYY-MM`, in order. */
  months: string[];
  /** The portal's `fp` value: `MMYYYY` of the LAST month. */
  fp: string;
  /** The year the financial year containing the period started in. */
  fyStartYear: number;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

function lastDayOf(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Throws `RangeError` for a string that is not a period; callers validate with `gstPeriod` first. */
export function periodRange(period: string): GstPeriodRange {
  const m = MONTH_RE.exec(period);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    return {
      kind: 'month',
      from: `${m[1]}-${m[2]}-01`,
      to: `${m[1]}-${m[2]}-${pad2(lastDayOf(year, month))}`,
      months: [period],
      fp: `${m[2]}${m[1]}`,
      fyStartYear: month >= 4 ? year : year - 1,
    };
  }
  const q = QUARTER_RE.exec(period);
  if (!q) throw new RangeError(`Not a GST period: ${period}`);
  const fyStartYear = Number(q[1]);
  const quarter = Number(q[2]);
  const months: string[] = [];
  for (let i = 0; i < 3; i += 1) {
    const idx = (quarter - 1) * 3 + i; // 0 = April
    const calMonth = ((idx + 3) % 12) + 1;
    const calYear = calMonth >= 4 ? fyStartYear : fyStartYear + 1;
    months.push(`${calYear}-${pad2(calMonth)}`);
  }
  const first = months[0]!;
  const last = months[2]!;
  const lastYear = Number(last.slice(0, 4));
  const lastMonth = Number(last.slice(5));
  return {
    kind: 'quarter',
    from: `${first}-01`,
    to: `${last}-${pad2(lastDayOf(lastYear, lastMonth))}`,
    months,
    fp: `${pad2(lastMonth)}${lastYear}`,
    fyStartYear,
  };
}

/** The period must not start before July 2017 or end after the current month (`todayIst` is `YYYY-MM-DD` in IST). */
export function isPeriodAllowed(period: string, todayIst: string): boolean {
  if (!gstPeriod.safeParse(period).success) return false;
  const range = periodRange(period);
  const currentMonth = todayIst.slice(0, 7);
  return range.months[0]! >= GST_FIRST_PERIOD && range.months[range.months.length - 1]! <= currentMonth;
}

const MONTH_NAMES: Record<string, string[]> = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  hi: ['जन॰', 'फ़र॰', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुल॰', 'अग॰', 'सित॰', 'अक्टू॰', 'नव॰', 'दिस॰'],
};

/** "Sep 2026" for a month, "Jul–Sep 2026" for a quarter (the year of its last month when it crosses a year end: "Jan–Mar 2027"). */
export function periodLabel(period: string, locale = 'en'): string {
  const names = MONTH_NAMES[locale.slice(0, 2)] ?? MONTH_NAMES.en!;
  const range = periodRange(period);
  const nameOf = (ym: string): string => names[Number(ym.slice(5)) - 1]!;
  const first = range.months[0]!;
  const last = range.months[range.months.length - 1]!;
  if (range.kind === 'month') return `${nameOf(first)} ${first.slice(0, 4)}`;
  return first.slice(0, 4) === last.slice(0, 4)
    ? `${nameOf(first)}–${nameOf(last)} ${last.slice(0, 4)}`
    : `${nameOf(first)} ${first.slice(0, 4)}–${nameOf(last)} ${last.slice(0, 4)}`;
}
