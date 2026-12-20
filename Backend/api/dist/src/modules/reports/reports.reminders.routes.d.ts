import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Payment reminders (T-1712), under `/api/v1/payment-tracking/reminders`. Every `requiredPermission` is written
 * out literally (D7): sending declares `sales.share`, reading `reports.view`; the controller path also requires
 * `reports.view` and `sales.view`. No route takes a company id from the client.
 */
export declare const reportsRemindersRoutes: FastifyPluginAsyncZod;
