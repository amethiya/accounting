import type { ComponentType } from 'react';

import { ExpenseAside } from './ExpenseReviewEditor.js';
import { PurchaseBillAside } from './PurchaseBillReviewEditor.js';

/**
 * Optional extra shown next to the review snapshot, per document type (T-1412: the document's source files).
 * T-4216 D3: the same map, in the same order, as `pages/practice-review-item/editors.ts` `REVIEW_ASIDES`; the
 * screen looks the type up here instead of testing document types inline. It cannot be one imported file: both
 * screens are pages and a page may not import another page (Feature-Sliced Design), and the asides themselves are
 * widget-level compositions a widget or entity could not hold. Add a new aside to both maps.
 */
export type ReviewAsideProps = { documentId: string; companyId: string };
export const REVIEW_ASIDES: Readonly<Record<string, ComponentType<ReviewAsideProps>>> = {
  purchase_bill: PurchaseBillAside,
  purchase_order: PurchaseBillAside,
  debit_note: PurchaseBillAside,
  expense: ExpenseAside,
};
