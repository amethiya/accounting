/**
 * T-1306 D2 (moved to shared by T-1506 D2): recurring schedule maths. Pure: dates are YYYY-MM-DD strings, arithmetic is UTC on
 * the calendar date, nothing reads a clock ("today" is passed in by the caller, taken in
 * Asia/Kolkata). No dependency: a week, month and year step is a few lines of integer maths.
 *
 *   week  : occurrence n = start + 7 * every * n days
 *   month : month = start month + every * n; day = min(dayOfMonth, last day of that month)
 *   year  : same month as the start, year = start year + every * n; day clamped (29 Feb -> 28 Feb)
 */
export type ScheduleUnit = 'week' | 'month' | 'year';

export interface Schedule {
  unit: ScheduleUnit;
  every: number;
  /** Null for a weekly schedule; otherwise the day of the month (defaults to the start date's day). */
  dayOfMonth: number | null;
  startDate: string;
  endDate: string | null;
  maxOccurrences: number | null;
}

/** Upper bound on the steps any search takes (a weekly schedule over ~380 years). Never reached in practice. */
const SEARCH_LIMIT = 20_000;

function parts(date: string): { y: number; m: number; d: number } {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return { y, m, d };
}

const daysInMonth = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();

const iso = (y: number, m: number, d: number): string => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);

/** The effective day of month: the given one, or the start date's day. */
export function effectiveDay(s: Pick<Schedule, 'dayOfMonth' | 'startDate'>): number {
  return s.dayOfMonth ?? parts(s.startDate).d;
}

/** Occurrence number `n` (0-based) of the schedule, ignoring the end conditions. */
export function occurrence(s: Schedule, n: number): string {
  const start = parts(s.startDate);
  if (s.unit === 'week') return iso(start.y, start.m, start.d + 7 * s.every * n);
  const dom = effectiveDay(s);
  if (s.unit === 'month') {
    const index = start.y * 12 + (start.m - 1) + s.every * n;
    const y = Math.floor(index / 12);
    const m = (index % 12) + 1;
    return iso(y, m, Math.min(dom, daysInMonth(y, m)));
  }
  const y = start.y + s.every * n;
  return iso(y, start.m, Math.min(dom, daysInMonth(y, start.m)));
}

/** The first occurrence on or after `date` (a search, so a profile whose first dates were skipped still resolves). */
export function firstOnOrAfter(s: Schedule, date: string): string {
  for (let n = 0; n < SEARCH_LIMIT; n += 1) {
    const d = occurrence(s, n);
    if (d >= date && d >= s.startDate) return d;
  }
  throw new Error('recurring schedule: no occurrence found within the search limit.');
}

/** The first occurrence strictly after `date`. */
export function firstAfter(s: Schedule, date: string): string {
  for (let n = 0; n < SEARCH_LIMIT; n += 1) {
    const d = occurrence(s, n);
    if (d > date && d >= s.startDate) return d;
  }
  throw new Error('recurring schedule: no occurrence found within the search limit.');
}

/** The end conditions: `date` is not past the end date and fewer than `maxOccurrences` have been generated. */
export function withinLimits(s: Schedule, date: string, generatedCount: number): boolean {
  if (s.endDate !== null && date > s.endDate) return false;
  if (s.maxOccurrences !== null && generatedCount >= s.maxOccurrences) return false;
  return true;
}

/** The next run date on or after `from`, or null when the schedule has finished. */
export function nextRunFrom(s: Schedule, from: string, generatedCount: number): string | null {
  const d = firstOnOrAfter(s, from);
  return withinLimits(s, d, generatedCount) ? d : null;
}

/** The run date after `date` (a run that just generated `generatedCount` drafts in total), or null when finished. */
export function nextRunAfter(s: Schedule, date: string, generatedCount: number): string | null {
  const d = firstAfter(s, date);
  return withinLimits(s, d, generatedCount) ? d : null;
}

/** The next `count` run dates starting at `nextRunDate` (inclusive), honouring the end conditions. For the UI. */
export function upcoming(s: Schedule, nextRunDate: string | null, generatedCount: number, count: number): string[] {
  const out: string[] = [];
  let date = nextRunDate;
  let generated = generatedCount;
  while (date !== null && out.length < count) {
    out.push(date);
    generated += 1;
    date = nextRunAfter(s, date, generated);
  }
  return out;
}

/**
 * Structural checks Zod cannot express. Returns the offending field, or null when valid.
 * (`every` and `dayOfMonth` ranges are the shared Zod schema's.)
 */
export function scheduleProblem(s: Schedule): string | null {
  if (s.endDate !== null && s.endDate < s.startDate) return 'endDate';
  if (s.unit === 'week' && s.dayOfMonth !== null) return 'dayOfMonth';
  const first = firstOnOrAfter(s, s.startDate);
  if (!withinLimits(s, first, 0)) return 'endDate';
  return null;
}
