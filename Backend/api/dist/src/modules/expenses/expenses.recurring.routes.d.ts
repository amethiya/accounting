import './expenses.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Recurring expenses (T-1506), under `/api/v1/expenses/recurring`. Every route declares its
 * `requiredPermission` literally at the call site and takes no company id from the client (the company is
 * the session's, verified by the tenancy plugin). The static `/expenses/recurring` segment is registered
 * beside `/expenses/:id` (T-1503); find-my-way prefers the static segment, so it is not captured.
 */
export declare const expensesRecurringRoutes: FastifyPluginAsyncZod;
