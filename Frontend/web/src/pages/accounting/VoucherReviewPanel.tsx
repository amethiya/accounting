import type { ReviewItemSummaryView, ReviewStatusView } from '@books/shared';

import { ReviewComments } from '../../widgets/review-comments/index.js';
import { ReviewDiff } from '../../widgets/review-diff/index.js';
import { ReviewPanel } from '../../widgets/review-panel/index.js';
import { ReviewTimeline } from '../../widgets/review-timeline/index.js';

/**
 * The review panel with its timeline, diff and comments wired together. Widgets never import
 * each other, so this page-level piece is where they meet (T-1102 reuses it on the review screen).
 */
export function VoucherReviewPanel({ status }: { status: ReviewStatusView & { item: ReviewItemSummaryView } }) {
  return (
    <ReviewPanel
      status={status}
      ask={false}
      timeline={<ReviewTimeline itemId={status.item.id} renderDiff={(before, after) => <ReviewDiff before={before} after={after} documentType={status.item.documentType} />} />}
      comments={<ReviewComments itemId={status.item.id} capabilities={status.capabilities} />}
    />
  );
}
