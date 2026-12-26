import './banking.sources.js';
import { bankingChequePrintRoutes } from './banking.cheque-print.routes.js';
import { bankingChequesRoutes } from './banking.cheques.routes.js';
import { bankingContraRoutes } from './banking.contra.routes.js';
import { bankingDocumentsRoutes } from './banking.documents.routes.js';
import { bankingOnAccountRoutes } from './banking.on-account.routes.js';
import { bankingReconciliationRoutes } from './banking.reconciliation.routes.js';
import { bankingSalesReceiptsRoutes } from './banking.sales-receipts.routes.js';
import { bankingSettlementsRoutes } from './banking.settlements.routes.js';
import { bankingSmallBalancesRoutes } from './banking.small-balances.routes.js';
import './banking.year-end-check.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Banking (M8), under `/api/v1/banking` (each sub-plugin declares its full `/banking/...` paths, like expenses). T-1601 registers five empty sub-plugins so the later tickets edit
 * disjoint files: settlements (T-1602), documents (T-1603), contra (T-1604), cheques (T-1606),
 * reconciliation (T-1607). Static paths (`/cheques`, `/reconciliation`, `/open-items`, `/settlements`,
 * `/contras`) must be registered before the `/:type` document routes by the ticket that adds them.
 */
export const bankingRoutes: FastifyPluginAsyncZod = async (app) => {
  await app.register(bankingSettlementsRoutes);
  await app.register(bankingChequesRoutes);
  await app.register(bankingChequePrintRoutes);
  await app.register(bankingReconciliationRoutes);
  await app.register(bankingContraRoutes);
  await app.register(bankingSalesReceiptsRoutes);
  await app.register(bankingOnAccountRoutes);
  await app.register(bankingSmallBalancesRoutes);
  await app.register(bankingDocumentsRoutes);
};
