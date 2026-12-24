import type { ReviewReviewer, ReviewStatusView } from '@books/shared';

import { ApiError } from '../../../shared/api/client.js';
import { useReviewTranslation } from '../../../shared/i18n/index.js';

/**
 * Who reviews a submission, as a short phrase: the accounting firm's name (Q-REV-06 A: the firm,
 * never its staff) or "your approvers" when the company reviews itself or no firm is engaged.
 */
export function useReviewerName() {
  const { t } = useReviewTranslation();
  return {
    ofReviewer: (reviewer: ReviewReviewer): string =>
      reviewer.kind === 'firm' ? reviewer.name : t('review:reviewer.company'),
    ofStatus: (status: ReviewStatusView): string =>
      status.policy.route === 'practice' && !status.policy.routeFallback && status.policy.managingFirm
        ? status.policy.managingFirm.name
        : t('review:reviewer.approvers'),
  };
}

/**
 * True when a posted manual entry may no longer be edited, voided or reversed by this caller:
 * the accounting firm controls the books while it reviews them (T-1002 D4, Q-REV-19 A). The
 * server enforces it; this only keeps the controls from being offered. Fail-closed: an unknown
 * status is treated as blocked by the caller.
 */
export function postedChangeBlocked(status: ReviewStatusView): boolean {
  return status.policy.policy === 'practice' && status.policy.managingFirm !== null && !status.capabilities.directPostAllowed;
}

/** The server refused because the item moved on under us (version, state or a started review): reload and look again (T-1005 D5). */
export function isReviewConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409;
}

/**
 * True when the books are practice-controlled FOR THIS CALLER: the policy is "practice" with a managing firm and the caller is not
 * admitted through that firm. Unlike `postedChangeBlocked` it ignores the approve key (`directPostAllowed` includes it), so the firm's
 * own staff are not told "your accountant handles it". Per-action permissions stay with the `<Can>` wrappers. Fail-closed: an unknown
 * admission (`via` null) counts as blocked.
 */
export function practiceControlledForCaller(
  status: ReviewStatusView,
  via: { scopeType: string; scopeId: string | null } | null,
): boolean {
  const { policy, managingFirm } = status.policy;
  if (policy !== 'practice' || managingFirm === null) return false;
  return !(via !== null && via.scopeType === 'ca_firm' && via.scopeId === managingFirm.id);
}
