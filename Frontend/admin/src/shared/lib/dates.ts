import { format, parseISO } from 'date-fns';

/** Formats an ISO date/date-time string as DD-MM-YYYY — the app-wide date format (HANDOFF §4.3). */
export function formatDate(iso: string): string {
  return format(parseISO(iso), 'dd-MM-yyyy');
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function toIsoDate(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

/** Today in the viewer's local calendar, as `YYYY-MM-DD`. */
export function todayIso(): string {
  return toIsoDate(new Date());
}

/** True for a real calendar date written `YYYY-MM-DD`. */
export function isIsoDate(value: string | null | undefined): value is string {
  return !!value && DATE_ONLY.test(value) && toIsoDate(parseISO(value)) === value;
}

/** An ISO date plus a whole number of days, as `YYYY-MM-DD`. */
export function addDaysIso(iso: string, days: number): string {
  const date = parseISO(iso);
  return toIsoDate(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days));
}
