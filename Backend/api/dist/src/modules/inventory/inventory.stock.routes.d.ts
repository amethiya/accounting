import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Stock reads and valuation methods (T-1203), under `/api/v1/inventory`. Cost and value fields
 * are `null` for callers without `accounting.view` (the controller decides, T-1201 D14). The
 * method change is `settings.edit` on the route and `inventory.view` in the controller (Q-INV-13 A).
 */
export declare const inventoryStockRoutes: FastifyPluginAsyncZod;
