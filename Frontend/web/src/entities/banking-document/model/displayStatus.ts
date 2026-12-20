import type { BankingDocStatus, ReviewHeadView } from "@books/shared";

export type BankingDisplayStatus =
  BankingDocStatus | "pending_review" | "returned";

/**
 * What a banking document is, in one word: its own status, except that a draft in review reads "Pending review" or
 * "Returned" (T-1611 D2). Colour plus the word, never colour alone.
 */
export function bankingDisplayStatus(
  status: BankingDocStatus,
  review: Pick<ReviewHeadView, "state"> | null,
): BankingDisplayStatus {
  if (status === "draft" && review) {
    if (review.state === "submitted") return "pending_review";
    if (review.state === "returned") return "returned";
  }
  return status;
}

/** True while the document is a draft the firm or approver has (submitted) or sent back (returned): it has no number yet. */
export const isUnderReview = (
  review: Pick<ReviewHeadView, "state"> | null,
): boolean => review?.state === "submitted" || review?.state === "returned";
