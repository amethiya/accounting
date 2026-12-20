import './expenses.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Expense documents (T-1503), under `/api/v1/expenses`. Every `requiredPermission` is written out literally at
 * the call site so the `onRoute` enumeration sees a real declaration per route (a route without one denies).
 * `POST /expenses` with `post: true` also checks `expenses.approve` in the controller (D5). No route takes a
 * company id from the client: the company comes from the caller's session (`X-Company-Id`).
 */
export declare const expensesDocumentsRoutes: FastifyPluginAsyncZod;
