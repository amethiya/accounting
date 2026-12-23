import type { TdsSummaryView } from '@books/shared';

const month = (m: string, dueOn: string) => ({ month: m, tax: '0.00', deposited: '0.00', owed: '0.00', dueOn, overdue: false, interestIfPaidToday: '0.00' });

/** A quarter with nothing left to do; tests override what they are about. */
export function tdsSummaryFixture(over: Partial<TdsSummaryView> = {}): TdsSummaryView {
  return {
    kind: 'tds', taxYear: 2026, quarter: 'Q2', form: '140', returnDueOn: '2026-10-31', today: '2026-10-10',
    tax: '0.00', deposited: '0.00', owed: '0.00', draftCount: 0, pendingCount: 0, pendingTax: '0.00', partiesWithoutSection: 0,
    missingPanCount: 0, missingChallanCount: 0, tanMissing: false, sections: [], canPost: true,
    months: [month('2026-07', '2026-08-07'), month('2026-08', '2026-09-07'), month('2026-09', '2026-10-07')],
    ...over,
  };
}
