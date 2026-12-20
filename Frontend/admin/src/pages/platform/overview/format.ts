import type { PlatformAnalyticsTrendsView } from '@books/shared';

import { ApiError } from '../../../shared/api/index.js';

export function localeTag(language: string): string {
  return language.startsWith('hi') ? 'hi-IN' : 'en-IN';
}

/** Indian-grouped integer (counts only, never money). */
export function formatCount(value: number, language: string): string {
  return new Intl.NumberFormat(localeTag(language)).format(value);
}

/** True when the API refused the call for permission reasons (hide the section rather than show an error). */
export function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

/** Chart rows for a trends response: one row per bucket with a short label and the chosen series. */
export function trendRows(
  data: PlatformAnalyticsTrendsView,
  series: Record<string, number[] | null>,
  language: string,
): Record<string, string | number>[] {
  const monthly = data.granularity === 'month';
  const fmt = new Intl.DateTimeFormat(localeTag(language), monthly ? { month: 'short', year: '2-digit', timeZone: 'UTC' } : { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return data.buckets.map((bucket, index) => {
    const [y = 1970, m = 1, d = 1] = bucket.split('-').map((p) => Number.parseInt(p, 10));
    const row: Record<string, string | number> = { bucket, label: fmt.format(new Date(Date.UTC(y, m - 1, monthly ? 1 : d))) };
    for (const [key, values] of Object.entries(series)) row[key] = values?.[index] ?? 0;
    return row;
  });
}
