import type { YearEndOverview } from '@books/shared';

export type FinancialYearState = 'open' | 'inProgress' | 'ready' | 'attention' | 'closed';

/** One word for where a year stands (T-2011 D2). Without the overview (still loading, or refused) a year is just open or closed. */
export function financialYearState(
  year: { status: 'open' | 'closed'; startDate: string; endDate: string },
  overview: YearEndOverview | undefined,
  today: string,
): FinancialYearState {
  if (year.status === 'closed') return 'closed';
  const now = overview?.today ?? today;
  if (now >= year.startDate && now <= year.endDate) return 'inProgress';
  if (!overview || now < year.startDate) return 'open';
  return overview.canClose ? 'ready' : 'attention';
}
