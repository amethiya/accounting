import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Godowns (T-1203 D1), under `/api/v1/inventory/godowns`. Every `requiredPermission` is written
 * out literally at its call site so T-0207's `onRoute` enumeration sees a real declaration per
 * route (fail-closed). The status route is `inventory.delete` (the masters status pattern);
 * `make-default` is `inventory.edit`. No route takes a company id from the client.
 */
export declare const inventoryGodownsRoutes: FastifyPluginAsyncZod;
