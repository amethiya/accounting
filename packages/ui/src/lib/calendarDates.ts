/** Plain `YYYY-MM-DD` maths for the calendar components. Dates are calendar days: no time and no time zone. */
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isoOf(year: number, monthIndex: number, day: number): string {
  const d = new Date(year, monthIndex, day);
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function partsOf(iso: string): { year: number; month: number; day: number } | null {
  const m = ISO.exec(iso);
  return m ? { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) } : null;
}

export function shiftDays(iso: string, days: number): string {
  const p = partsOf(iso);
  return p ? isoOf(p.year, p.month, p.day + days) : iso;
}

/** The same day in another month, or that month's last day when it is shorter. */
export function shiftMonths(iso: string, months: number): string {
  const p = partsOf(iso);
  if (!p) return iso;
  const last = new Date(p.year, p.month + months + 1, 0).getDate();
  return isoOf(p.year, p.month + months, Math.min(p.day, last));
}

export function todayIsoLocal(): string {
  const d = new Date();
  return isoOf(d.getFullYear(), d.getMonth(), d.getDate());
}

export type RangePreset = 'today' | 'thisMonth' | 'lastMonth' | 'thisQuarter' | 'thisYear' | 'lastYear';
export const RANGE_PRESET_ORDER: readonly RangePreset[] = ['today', 'thisMonth', 'lastMonth', 'thisQuarter', 'thisYear', 'lastYear'];

/** The dates of a shortcut. Years and quarters are financial ones, starting in `startMonth` (1-12, April in India). */
export function rangePreset(preset: RangePreset, today: string, startMonth = 4): { from: string; to: string } {
  const p = partsOf(today) ?? { year: 1970, month: 0, day: 1 };
  if (preset === 'today') return { from: today, to: today };
  if (preset === 'thisMonth') return { from: isoOf(p.year, p.month, 1), to: isoOf(p.year, p.month + 1, 0) };
  if (preset === 'lastMonth') return { from: isoOf(p.year, p.month - 1, 1), to: isoOf(p.year, p.month, 0) };
  const intoYear = (p.month - (startMonth - 1) + 12) % 12;
  if (preset === 'thisQuarter') {
    const first = p.month - (intoYear % 3);
    return { from: isoOf(p.year, first, 1), to: isoOf(p.year, first + 3, 0) };
  }
  const first = p.month - intoYear - (preset === 'lastYear' ? 12 : 0);
  return { from: isoOf(p.year, first, 1), to: isoOf(p.year, first + 12, 0) };
}
