/** Dates as text: `YYYY-MM-DD` from the server, DD-MM-YYYY on the screen. */
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (value: number, width = 2): string => String(value).padStart(width, '0');

/** An ISO date is read as a local calendar day, an ISO date-time as a moment. */
function parseIso(iso: string): Date {
  const match = DATE_ONLY.exec(iso);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date(iso);
}

export function toIsoDate(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatDate(iso: string): string {
  const date = parseIso(iso);
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${pad(date.getFullYear(), 4)}`;
}

export function formatDateTime(iso: string): string {
  const date = parseIso(iso);
  return `${formatDate(iso)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function isIsoDate(value: string | null | undefined): value is string {
  return !!value && DATE_ONLY.test(value) && toIsoDate(parseIso(value)) === value;
}
