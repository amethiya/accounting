import type { DashboardPeriodKey, DashboardPeriodView } from '@books/shared';

/**
 * T-2701 D4 - the FY-aware period resolver. Pure date arithmetic on `YYYY-MM-DD` strings (UTC, no timezone
 * drift). "Today" is the server date in Asia/Kolkata; the financial year starts on the company's FY start month.
 */

const pad = (n: number): string => String(n).padStart(2, '0');

interface Ymd {
  y: number;
  m: number;
  d: number;
}

function parse(date: string): Ymd {
  const [y, m, d] = date.split('-').map((p) => parseInt(p, 10)) as [number, number, number];
  return { y, m, d };
}
const fmt = ({ y, m, d }: Ymd): string => `${y}-${pad(m)}-${pad(d)}`;
const lastDay = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** `date` shifted by whole months; the day is clipped to the target month's end. */
export function addMonths(date: string, months: number): string {
  const { y, m, d } = parse(date);
  const idx = y * 12 + (m - 1) + months;
  const ny = Math.floor(idx / 12);
  const nm = (idx % 12) + 1;
  return fmt({ y: ny, m: nm, d: Math.min(d, lastDay(ny, nm)) });
}

export function addDays(date: string, days: number): string {
  const { y, m, d } = parse(date);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return fmt({ y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() });
}

const monthStart = (date: string): string => `${date.slice(0, 7)}-01`;
const monthEnd = (date: string): string => {
  const { y, m } = parse(date);
  return fmt({ y, m, d: lastDay(y, m) });
};

/** The server's current date in Asia/Kolkata. */
export function todayInKolkata(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return parts;
}

/** First day of the financial year containing `date`. */
export function fyStartOf(date: string, startMonth: number): string {
  const { y, m } = parse(date);
  return `${m >= startMonth ? y : y - 1}-${pad(startMonth)}-01`;
}

/** First day of the FY quarter (3-month block counted from the FY start) containing `date`. */
function quarterStartOf(date: string, startMonth: number): string {
  const fyStart = fyStartOf(date, startMonth);
  const a = parse(fyStart);
  const b = parse(date);
  const monthsIn = (b.y - a.y) * 12 + (b.m - a.m);
  return addMonths(fyStart, Math.floor(monthsIn / 3) * 3);
}

export function resolvePeriod(key: DashboardPeriodKey, today: string, startMonth: number): DashboardPeriodView {
  // `toDate` periods end today and compare with the same span `shift` months earlier (clipped).
  const toDate = (from: string, shift: number): DashboardPeriodView => ({
    key,
    from,
    to: today,
    previousFrom: addMonths(from, -shift),
    previousTo: addMonths(today, -shift),
  });
  // Full periods compare with the whole period before them.
  const full = (from: string, to: string, shift: number): DashboardPeriodView => ({
    key,
    from,
    to,
    previousFrom: addMonths(from, -shift),
    previousTo: addDays(from, -1),
  });
  switch (key) {
    case 'thisMonth':
      return toDate(monthStart(today), 1);
    case 'lastMonth': {
      const from = addMonths(monthStart(today), -1);
      return full(from, monthEnd(from), 1);
    }
    case 'thisQuarter':
      return toDate(quarterStartOf(today, startMonth), 3);
    case 'thisFy':
      return toDate(fyStartOf(today, startMonth), 12);
    case 'lastFy': {
      const from = addMonths(fyStartOf(today, startMonth), -12);
      return full(from, addDays(addMonths(from, 12), -1), 12);
    }
  }
}

/** `YYYY-MM` months ending with the month of `today`, oldest first. */
export function monthsEndingAt(today: string, count: number): string[] {
  const first = addMonths(monthStart(today), -(count - 1));
  return Array.from({ length: count }, (_, i) => addMonths(first, i).slice(0, 7));
}
