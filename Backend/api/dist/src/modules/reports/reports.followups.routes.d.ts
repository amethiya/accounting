import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Payment follow-ups (T-1712), under `/api/v1/payment-tracking`. Receivable routes declare `sales.edit`, payable
 * routes `purchase.edit` (D8); the service also requires `reports.view` and the side's view key. Reads declare
 * `reports.view`; rows of a side the caller cannot view are filtered out. No route takes a company id from the client.
 */
export declare const reportsFollowUpsRoutes: FastifyPluginAsyncZod;
