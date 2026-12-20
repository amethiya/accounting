import './banking.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Open items and settlement reads (T-1602), full `/banking/...` paths. Every `requiredPermission` is written
 * literally at the call site (a route without one denies). The three settlement reads hold the TARGET module's
 * view key, so a Sales User sees what was received against invoices without any banking key. Importing
 * `banking.guards.js` registers the void guards (D6) at module load.
 */
export declare const bankingSettlementsRoutes: FastifyPluginAsyncZod;
