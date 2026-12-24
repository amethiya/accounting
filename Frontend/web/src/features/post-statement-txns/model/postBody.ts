import type { PostPreview, PostPreviewBody, PostSelection, PostTxnsBody, StatementPostSkipReason, TxnSelection } from '@books/shared';

/** The post endpoints take the same two selection modes; a filter defaults to assigned rows on the server. */
export function toPostSelection(selection: TxnSelection): PostSelection {
  return selection.mode === 'ids'
    ? { mode: 'ids', ids: selection.ids }
    : { mode: 'filter', filter: { ...selection.filter, assignment: selection.filter.assignment ?? 'assigned' }, expectedCount: selection.expectedCount };
}

export function previewBodyOf(selection: TxnSelection, includeFlagged: boolean): PostPreviewBody {
  return { selection: toPostSelection(selection), includeFlagged };
}

/** HANDOFF §9.4: the post carries exactly the numbers (and the token) of the preview the user is looking at. */
export function postBodyOf(selection: TxnSelection, includeFlagged: boolean, preview: PostPreview): PostTxnsBody {
  return {
    selection: toPostSelection(selection),
    includeFlagged,
    confirmed: true,
    expected: {
      count: preview.eligible.count,
      totalDebit: preview.eligible.totalDebit,
      totalCredit: preview.eligible.totalCredit,
      selectionToken: preview.eligible.selectionToken,
    },
  };
}

/** Where the user can go to fix a skip reason; absent when there is nothing to fix. */
export const SKIP_FIX_HREF = {
  duplicate: '/statement/transactions?assignment=all&flags=duplicate',
  unassigned: '/statement/transactions',
  party_unlinked: '/statement/parties?linked=false',
  ledger_inactive: '/masters/ledgers',
  ledger_not_allowed: '/statement/parties',
  bank_ledger_missing: '/masters/bank-accounts',
  before_books_start: '/accounting/settings',
  period_locked: '/accounting/settings',
} as const;

export type SkipFixReason = keyof typeof SKIP_FIX_HREF;

export function isFixable(reason: StatementPostSkipReason): reason is SkipFixReason {
  return reason in SKIP_FIX_HREF;
}
