import './inventory.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Inventory (M14), under `/api/v1/inventory`. T-1201 registers four empty
 * sub-plugins so T-1203 (godowns, stock), T-1204 (documents) and T-1209 (items)
 * each edit disjoint files. Importing `inventory.guards.js` registers the
 * item-change guard with masters (T-1201 D12) when the app boots.
 */
export declare const inventoryRoutes: FastifyPluginAsyncZod;
