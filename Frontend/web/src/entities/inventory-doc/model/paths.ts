import type { InventoryDocKind } from '../../../shared/api/inventory.js';

/** The section path of a document kind: `/inventory/transfers` or `/inventory/adjustments`. */
export const inventoryDocBase = (kind: InventoryDocKind): string => (kind === 'transfer' ? '/inventory/transfers' : '/inventory/adjustments');

export const inventoryDocPath = (kind: InventoryDocKind, id: string): string => `${inventoryDocBase(kind)}/${id}`;
export const inventoryDocNewPath = (kind: InventoryDocKind): string => `${inventoryDocBase(kind)}/new`;
