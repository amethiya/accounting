import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Banking sub-plugin for reconciliation and the BRS (T-1607), full `/banking/reconciliation/...` paths. The static
 * `reconciliation` segment wins over the `/banking/:type` document routes. Every `requiredPermission` is written out
 * literally. No route takes a company id from the client.
 *
 * The reconcile actions (preview and confirm of the auto-match, manual and bank-date matches, undo) carry `banking.edit`; the
 * service also requires `statement.approve` against the admitting permission set (T-1607 D10, Q-BNK-01 A, built on the
 * recommendation).
 */
export declare const bankingReconciliationRoutes: FastifyPluginAsyncZod;
