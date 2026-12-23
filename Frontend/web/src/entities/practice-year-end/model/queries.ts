import type { PracticeYearEndQuery } from '@books/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { getPracticeYearEnd } from '../../../shared/api/practice.js';

export const practiceYearEndKeys = {
  board: (firmId: string, query: Partial<PracticeYearEndQuery>) => ['practice', firmId, 'year-end', query] as const,
};

/** Which of the firm's clients have closed a year and exported its ITR papers (T-2006 #1). Status only, never a figure. */
export function usePracticeYearEnd(firmId: string, query: Partial<PracticeYearEndQuery> & { fy: number }) {
  return useQuery({
    queryKey: practiceYearEndKeys.board(firmId, query),
    queryFn: ({ signal }) => getPracticeYearEnd(firmId, query, signal),
    placeholderData: keepPreviousData,
  });
}

const APRIL = 4;

/** The start year of the April-March year that ended last, e.g. 2025 any time in FY 2026-27. */
export function previousFyStart(today: string): number {
  const [year, month] = today.split('-').map(Number);
  return (month ?? 1) >= APRIL ? (year ?? 0) - 1 : (year ?? 0) - 2;
}

/** `2025-26` for 2025. */
export function fyLabelOf(startYear: number): string {
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}
