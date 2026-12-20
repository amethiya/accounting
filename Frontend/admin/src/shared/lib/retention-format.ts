/** Display helpers for the data-retention page (T-4221). Counts and byte totals are plain integers from the API, never money. */

const IST = 'Asia/Kolkata';

function localeTag(language: string): string {
  return language.startsWith('hi') ? 'hi-IN' : 'en-IN';
}

/** "25 Oct 2026, 02:30 pm" in IST. */
export function formatDateTimeIst(iso: string, language: string): string {
  return new Intl.DateTimeFormat(localeTag(language), { dateStyle: 'medium', timeStyle: 'short', timeZone: IST }).format(new Date(iso));
}

/** "5 minutes ago" / "in 3 hours". */
export function formatRelative(iso: string, language: string, now: number = Date.now()): string {
  const diffSeconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(localeTag(language), { numeric: 'auto' });
  const abs = Math.abs(diffSeconds);
  if (abs < 60) return rtf.format(diffSeconds, 'second');
  if (abs < 3600) return rtf.format(Math.round(diffSeconds / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diffSeconds / 3600), 'hour');
  return rtf.format(Math.round(diffSeconds / 86400), 'day');
}

/** Indian-grouped integer. */
export function formatCount(value: number, language: string): string {
  return new Intl.NumberFormat(localeTag(language)).format(value);
}

/** Bytes as B / KB / MB / GB (1024 base). */
export function formatBytes(bytes: number, language: string): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const nf = new Intl.NumberFormat(localeTag(language), { maximumFractionDigits: unit === 0 ? 0 : 1 });
  return `${nf.format(value)} ${units[unit]}`;
}
