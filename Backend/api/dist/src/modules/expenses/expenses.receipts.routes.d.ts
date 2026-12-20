import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Expense receipts (T-1505), under `/api/v1/expenses/receipts`. Every `requiredPermission` is written literally
 * at the call site (a route without one denies). The company comes from the caller's session; the second key of
 * an upload with `expenseId` and the uploader-or-approver rule of remove are checked in the controller / service.
 * The upload is multipart with a 10 MB limit enforced while streaming.
 */
export declare const expensesReceiptsRoutes: FastifyPluginAsyncZod;
