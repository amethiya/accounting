import type { TdsSummaryView } from '@books/shared';

/** What would make the return incomplete, in the order a person would fix it. Pure, so it can be tested. */
export function exportProblems(s: TdsSummaryView): { key: 'tan' | 'pending' | 'draft' | 'owed' | 'pan' | 'challan'; count: number }[] {
  return [
    { key: 'tan' as const, count: s.tanMissing ? 1 : 0 },
    { key: 'pending' as const, count: s.pendingCount },
    { key: 'draft' as const, count: s.draftCount },
    { key: 'owed' as const, count: s.months.filter((m) => m.owed !== '0.00').length },
    { key: 'pan' as const, count: s.missingPanCount },
    { key: 'challan' as const, count: s.missingChallanCount },
  ].filter((p) => p.count > 0);
}
