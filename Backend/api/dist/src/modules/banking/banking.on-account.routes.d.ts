import './banking.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Settle-on-account (T-4203), full `/banking/...` paths. Every `requiredPermission` is written literally at the call
 * site (a route without one denies). Registered before the `/:type` document routes so `on-account` is never read as a type.
 */
export declare const bankingOnAccountRoutes: FastifyPluginAsyncZod;
