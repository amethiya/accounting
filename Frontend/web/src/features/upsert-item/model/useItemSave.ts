import type { ItemResponse } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { createStockItem, inventoryKeys, updateStockItem } from '../../../shared/api/inventory.js';
import { createMaster, mastersKeys, updateMaster } from '../../../shared/api/masters.js';
import { useAnyPermission } from '../../../shared/hooks/useAnyPermission.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';

export interface ItemWriteRoute {
  /** True when the save goes through `/inventory/items` (goods only, rates the caller may not see are refused). */
  viaInventory: boolean;
  /** Which rate groups this caller may see and set. */
  visible: { cost: boolean; sale: boolean };
}

/**
 * Which endpoint an item save uses and which rates the form shows (T-1207 D7). A caller who holds
 * `masters.create` / `masters.edit` keeps the masters endpoint. One who only holds
 * `inventory.create` / `inventory.edit` (the Store User) saves through `/inventory/items`.
 *
 * Rate visibility: an existing item says so itself (`ratesVisible` on the response, the server's
 * answer). For a new item there is no response yet, so the form mirrors the server's rule on the
 * permission keys (cost needs `accounting.view`, sale rate `accounting.view` or `sales.view`),
 * fail-closed: an unknown key hides the field, and the server refuses a write it does not allow.
 */
export function useItemWriteRoute(mode: 'create' | 'edit', item: ItemResponse | undefined): ItemWriteRoute {
  const canMasters = useAnyPermission([mode === 'create' ? 'masters.create' : 'masters.edit']);
  const canInventory = useAnyPermission([mode === 'create' ? 'inventory.create' : 'inventory.edit']);
  const canSeeAccounting = usePermission('accounting.view');
  const canSeeSales = usePermission('sales.view');
  const viaInventory = !canMasters && canInventory;
  if (mode === 'edit' && item) {
    return { viaInventory, visible: { cost: item.ratesVisible.cost, sale: item.ratesVisible.sale } };
  }
  return { viaInventory, visible: { cost: canSeeAccounting, sale: canSeeAccounting || canSeeSales } };
}

/** Create and update for an item through whichever endpoint `route` names; both refresh masters and inventory caches. */
export function useItemSave(route: ItemWriteRoute) {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: mastersKeys.all(companyKey) });
    void queryClient.invalidateQueries({ queryKey: inventoryKeys.company(companyKey) });
  };

  const create = useMutation({
    mutationFn: (body: Parameters<typeof createMaster<'items'>>[1]) => {
      if (route.viaInventory) {
        const { itemType: _itemType, ...goodsOnly } = body;
        return createStockItem(goodsOnly);
      }
      return createMaster('items', body);
    },
    onSuccess: refresh,
  });

  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Parameters<typeof updateMaster<'items'>>[2] }) => {
      if (route.viaInventory) {
        const { itemType: _itemType, ...goodsOnly } = patch;
        return updateStockItem(id, goodsOnly);
      }
      return updateMaster('items', id, patch);
    },
    onSuccess: refresh,
  });

  return { create, update };
}
