// Plain-JS date helpers (no date-fns): this module is on the eager first-load path (T-4219 AC1), and date-fns' formatter tables cost ~22 kB there.
// Report screens that need richer date maths import date-fns themselves, inside their lazy chunks.

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (value: number, width = 2): string => String(value).padStart(width, '0');

/** Parses an ISO date (`YYYY-MM-DD`, read as a local calendar day) or ISO date-time into a `Date`. */
export function parseIsoDate(iso: string): Date {
  const match = DATE_ONLY.exec(iso);
  if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return new Date(iso);
}

/** Formats an ISO date/date-time string as DD-MM-YYYY — the app-wide date format (HANDOFF §4.3). */
export function formatDate(iso: string): string {
  const date = parseIsoDate(iso);
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${pad(date.getFullYear(), 4)}`;
}

/** Formats an ISO date-time as DD-MM-YYYY HH:mm in the viewer's time zone. */
export function formatDateTime(iso: string): string {
  const date = parseIsoDate(iso);
  return `${formatDate(iso)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** A `Date` as a plain `YYYY-MM-DD` string in the viewer's local calendar (what `<input type="date">` and the API speak). */
export function toIsoDate(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Today in the viewer's local calendar, as `YYYY-MM-DD`. */
export function todayIso(): string {
  return toIsoDate(new Date());
}

/** True for a real calendar date written `YYYY-MM-DD`. */
export function isIsoDate(value: string | null | undefined): value is string {
  return !!value && DATE_ONLY.test(value) && toIsoDate(parseIsoDate(value)) === value;
}

/** An ISO date plus a whole number of days, as `YYYY-MM-DD` (a due date from an invoice date and credit days). */
export function addDaysIso(iso: string, days: number): string {
  const date = parseIsoDate(iso);
  return toIsoDate(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days));
}

/** `2026-06` as "June 2026" in the viewer's language. */
export function formatMonth(month: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(parseIsoDate(`${month}-01`));
}
