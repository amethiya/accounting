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
