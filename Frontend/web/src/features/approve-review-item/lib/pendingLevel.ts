import type { ReviewApprovalView } from '@books/shared';

/** What the approve dialog says when this approval is one of several and not the last; null when approving posts. */
export function pendingLevel(approval: ReviewApprovalView | null | undefined): { level: number; total: number; next: string } | null {
  if (!approval || approval.done + 1 >= approval.total) return null;
  return { level: approval.done + 1, total: approval.total, next: approval.steps[approval.done + 1]?.roleName ?? '' };
}
