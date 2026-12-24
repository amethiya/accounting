import type { ReviewItemSummaryView, ReviewStatusView } from "@books/shared";

import { ReviewComments } from "../../widgets/review-comments/index.js";
import { ReviewDiff } from "../../widgets/review-diff/index.js";
import { ReviewPanel } from "../../widgets/review-panel/index.js";
import { ReviewTimeline } from "../../widgets/review-timeline/index.js";

/** The review panel (timeline, diff, comments) wired together for a receipt or payment. Widgets never import each other, so the page-level piece is where they meet. */
export function BankingReviewPanel({
  status,
}: {
  status: ReviewStatusView & { item: ReviewItemSummaryView };
}) {
  return (
    <ReviewPanel
      status={status}
      timeline={
        <ReviewTimeline
          itemId={status.item.id}
          renderDiff={(before, after) => (
            <ReviewDiff before={before} after={after} documentType={status.item.documentType} />
          )}
        />
      }
      comments={
        <ReviewComments
          itemId={status.item.id}
          capabilities={status.capabilities}
        />
      }
    />
  );
}
