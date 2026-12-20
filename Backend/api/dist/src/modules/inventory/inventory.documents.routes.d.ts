import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Stock transfers and stock adjustments (T-1204), under `/api/v1/inventory`. Every
 * `requiredPermission` is written out literally at the call site so T-0207's `onRoute`
 * enumeration sees a real declaration per route. `POST` with `post: true` also checks
 * `inventory.approve` in the controller (D5). No route takes a company id from the client.
 */
export declare const inventoryDocumentsRoutes: FastifyPluginAsyncZod;
