import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * T-1209: goods items for a stock keeper, under `/inventory/items`. One key per
 * route (HANDOFF §5.2): `inventory.create` / `inventory.edit`. Rates are hidden
 * from and refused from callers without the value permissions (masters.items.controller).
 * `itemType` is not accepted: these routes only ever make or edit goods.
 */
export declare const inventoryItemsRoutes: FastifyPluginAsyncZod;
