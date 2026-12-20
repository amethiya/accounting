import { InventoryDocList } from '../../widgets/inventory-doc-list/index.js';

/** `/inventory/adjustments` (T-1208 D1/D2): the company's stock adjustments. */
export function AdjustmentsPage() {
  return <InventoryDocList kind="adjustment" />;
}
