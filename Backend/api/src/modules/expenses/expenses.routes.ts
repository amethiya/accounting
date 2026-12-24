import { expensesDocumentsRoutes } from './expenses.documents.routes.js';
import { expensesReceiptsRoutes } from './expenses.receipts.routes.js';
import { expensesRecurringRoutes } from './expenses.recurring.routes.js';
import './expenses.year-end-check.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Expenses (M7), under `/api/v1/expenses`. T-1501 registers three empty sub-plugins so the later
 * tickets edit disjoint files: documents (T-1503), receipts (T-1505), recurring (T-1506).
 */
export const expensesRoutes: FastifyPluginAsyncZod = async (app) => {
  await app.register(expensesDocumentsRoutes);
  await app.register(expensesReceiptsRoutes);
  await app.register(expensesRecurringRoutes);
};
