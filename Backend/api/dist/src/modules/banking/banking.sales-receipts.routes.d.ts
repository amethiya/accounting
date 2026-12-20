import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Sales User receipts against invoices (T-1603 D11, Q-ROLE-10 A / Q-BNK-13 A), full `/banking/invoice-receipts...`
 * paths, gated by the SALES keys (no banking key is granted to the Sales User). Every `requiredPermission` is
 * written out literally. There is no post, void or allocations route here: a receipt is submitted for review and
 * posted by a `banking.approve` holder. Reads, edits and discards see only the caller's own `sales` receipts
 * (the service answers 404 for anything else). Static paths win over `/banking/:type`.
 */
export declare const bankingSalesReceiptsRoutes: FastifyPluginAsyncZod;
