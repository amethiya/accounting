import { TDS_FIRST_DATE, TDS_FIRST_TAX_YEAR, TDS_KINDS, TDS_QUARTERS, tdsQuarterOf, tdsTaxYearOf } from '@books/shared';
import type { TdsKind, TdsQuarter } from '@books/shared';

import type { TdsPeriod } from '../../../shared/api/tds.js';

/** The kind, tax year and quarter in a URL; anything missing or wrong falls back to TDS and today's quarter. */
export function parseTdsPeriod(params: URLSearchParams, today: string): TdsPeriod {
  const now = today < TDS_FIRST_DATE ? TDS_FIRST_DATE : today;
  const kind = params.get('kind');
  const quarter = params.get('quarter');
  const year = Number(params.get('year'));
  const current = tdsTaxYearOf(now);
  return {
    kind: (TDS_KINDS as readonly string[]).includes(kind ?? '') ? (kind as TdsKind) : 'tds',
    taxYear: Number.isInteger(year) && year >= TDS_FIRST_TAX_YEAR && year <= current ? year : current,
    quarter: (TDS_QUARTERS as readonly string[]).includes(quarter ?? '') ? (quarter as TdsQuarter) : tdsQuarterOf(now),
  };
}

/** Every tax year from the first one under the 2025 Act to today's, newest first. */
export function tdsYearOptions(today: string): number[] {
  const last = Math.max(TDS_FIRST_TAX_YEAR, tdsTaxYearOf(today));
  return Array.from({ length: last - TDS_FIRST_TAX_YEAR + 1 }, (_, i) => last - i);
}
