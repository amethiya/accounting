import { InventoryDocPage } from './InventoryDocPage.js';

/** `/inventory/transfers/new` and `/inventory/transfers/:id` (T-1208 D1): entry form, or the transfer with its actions. */
export function TransferPage() {
  return <InventoryDocPage kind="transfer" />;
}
