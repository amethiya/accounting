import './sales.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Recurring invoices, `/api/v1/sales/recurring` (T-1306). Every route declares its `requiredPermission`
 * literally at the call site and takes no company id from the client (the company is the session's,
 * verified by the tenancy plugin).
 */
export declare const salesRecurringRoutes: FastifyPluginAsyncZod;
