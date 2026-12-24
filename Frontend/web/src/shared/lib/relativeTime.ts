const UNITS: readonly { unit: Intl.RelativeTimeFormatUnit; ms: number }[] = [
  { unit: 'day', ms: 86_400_000 },
  { unit: 'hour', ms: 3_600_000 },
  { unit: 'minute', ms: 60_000 },
];

/**
 * "3 hours ago", in the viewer's language. Under a minute reads as "now". Falls back to the
 * absolute date for anything older than 30 days, where a relative phrase stops being useful.
 */
export function formatRelative(iso: string, locale: string, now: number = Date.now()): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return '';
  const diff = then - now;
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs > 30 * 86_400_000) return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(then);
  for (const { unit, ms } of UNITS) {
    if (abs >= ms) return format.format(Math.round(diff / ms), unit);
  }
  return format.format(0, 'second');
}
