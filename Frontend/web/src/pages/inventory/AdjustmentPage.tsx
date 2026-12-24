import { InventoryDocPage } from './InventoryDocPage.js';

/** `/inventory/adjustments/new` and `/inventory/adjustments/:id` (T-1208 D1): entry form, or the adjustment with its actions. */
export function AdjustmentPage() {
  return <InventoryDocPage kind="adjustment" />;
}
