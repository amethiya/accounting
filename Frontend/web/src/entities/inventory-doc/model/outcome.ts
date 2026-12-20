import type { StockWarning } from '@books/shared';

/** How an entry form ended, for the arrival banner on the document page. */
export type InventoryEntryOutcome = 'draft' | 'posted' | 'edited' | 'submitted';

export interface InventoryEntryExtra {
  warnings?: StockWarning[] | undefined;
  /** Submitted: the reviewer as a phrase (the firm's name or "your approvers"). */
  reviewer?: string | undefined;
  /** Saved as a draft but the submission failed (the reason, already translated). */
  submitError?: string | undefined;
}
