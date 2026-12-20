import { InventoryDocList } from '../../widgets/inventory-doc-list/index.js';

/** `/inventory/transfers` (T-1208 D1/D2): the company's stock transfers. Shown only while multiple godowns are on. */
export function TransfersPage() {
  return <InventoryDocList kind="transfer" />;
}
