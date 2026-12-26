import {
  balanceConfirmationQuery,
  balanceConfirmationResponse,
  partyStatementQuery,
  partyStatementResponse,
  dueDatesQuery,
  dueDatesResponse,
  outstandingQuery,
  outstandingResponse,
  purchaseRegisterQuery,
  purchaseRegisterResponse,
  purchaseReturnsRegisterQuery,
  purchaseReturnsRegisterResponse,
  itemWisePurchasesQuery,
  itemWisePurchasesResponse,
  supplierSummaryQuery,
  supplierSummaryResponse,
  expenseRegisterQuery,
  expenseRegisterResponse,
  expenseCategorySummaryQuery,
  expenseCategorySummaryResponse,
  agentSalesQuery,
  agentSalesResponse,
  agentSummaryQuery,
  agentSummaryResponse,
  customerSummaryQuery,
  customerSummaryResponse,
  itemWiseSalesQuery,
  itemWiseSalesResponse,
  quotationRegisterQuery,
  quotationRegisterResponse,
  salesRegisterQuery,
  salesRegisterResponse,
  salesReturnsRegisterQuery,
  salesReturnsRegisterResponse,
  balanceSheetQuery,
  cashFlowQuery,
  cashFlowResponse,
  fundFlowQuery,
  fundFlowResponse,
  lateInterestQuery,
  lateInterestResponse,
  balanceSheetResponse,
  profitAndLossQuery,
  profitAndLossResponse,
  bankBookQuery,
  cashBankBookResponse,
  cashBookQuery,
  reportCatalogResponse,
  reportKeyParams,
  voucherRegisterQuery,
  voucherRegisterResponse,
} from '@books/shared';

import { reportsCaFormatRoutes } from './reports.ca-format.routes.js';
import * as controller from './reports.controller.js';
import { reportsFollowUpsRoutes } from './reports.followups.routes.js';
import { reportsItrPackRoutes } from './reports.itr-pack.routes.js';
import { reportsRemindersRoutes } from './reports.reminders.routes.js';
import { reportsTaxFilingRoutes } from './reports.tax-filing.routes.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Reports (M9), under `/api/v1/reports`. Every `requiredPermission` is written out literally. Data routes added
 * by later tickets declare the report's first view key and call `canAccess` for the rest (D7). No route takes a
 * company id from the client.
 */
export const reportsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['reports'];
  const preValidation = controller.companyGuard;
  await app.register(reportsTaxFilingRoutes);
  await app.register(reportsItrPackRoutes);

  app.get(
    '/reports/catalog',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, response: { 200: reportCatalogResponse } } },
    controller.getCatalog,
  );

  app.put(
    '/reports/favourites/:key',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, params: reportKeyParams } },
    controller.putFavourite,
  );

  app.delete(
    '/reports/favourites/:key',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, params: reportKeyParams } },
    controller.deleteFavourite,
  );

  // T-1703: books reports. Declared key is the report's first view key; `reports.access.ts` adds the rest (accounting.view).
  app.get(
    '/reports/cash-book',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: cashBookQuery, response: { 200: cashBankBookResponse } } },
    controller.makeRunHandler('cash_book'),
  );
  app.get(
    '/reports/bank-book',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: bankBookQuery, response: { 200: cashBankBookResponse } } },
    controller.makeRunHandler('bank_book'),
  );
  app.get(
    '/reports/journal-register',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: voucherRegisterQuery, response: { 200: voucherRegisterResponse } } },
    controller.makeRunHandler('journal_register'),
  );

  // T-1704: financial statements. Declared key is the first view key; `reports.access.ts` adds the profit-figure keys.
  app.get(
    '/reports/profit-and-loss',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: profitAndLossQuery, response: { 200: profitAndLossResponse } } },
    controller.makeRunHandler('profit_and_loss'),
  );
  app.get(
    '/reports/balance-sheet',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: balanceSheetQuery, response: { 200: balanceSheetResponse } } },
    controller.makeRunHandler('balance_sheet'),
  );

  // T-1705: cash flow (indirect). Same access row as the other financial statements.
  app.get(
    '/reports/cash-flow',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: cashFlowQuery, response: { 200: cashFlowResponse } } },
    controller.makeRunHandler('cash_flow'),
  );
  app.get(
    '/reports/fund-flow',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: fundFlowQuery, response: { 200: fundFlowResponse } } },
    controller.makeRunHandler('fund_flow'),
  );
  // T-6703: `reports.access.ts` adds the side's own key (sales or purchases).
  app.get(
    '/reports/late-payment-interest',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: lateInterestQuery, response: { 200: lateInterestResponse } } },
    controller.makeRunHandler('late_payment_interest'),
  );

  // T-1706: sales registers. Declared key is the first view key; `reports.access.ts` adds `sales.view`.
  app.get(
    '/reports/sales-register',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: salesRegisterQuery, response: { 200: salesRegisterResponse } } },
    controller.makeRunHandler('sales_register'),
  );
  app.get(
    '/reports/sales-returns-register',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: salesReturnsRegisterQuery, response: { 200: salesReturnsRegisterResponse } } },
    controller.makeRunHandler('sales_returns_register'),
  );
  app.get(
    '/reports/item-wise-sales',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: itemWiseSalesQuery, response: { 200: itemWiseSalesResponse } } },
    controller.makeRunHandler('item_wise_sales'),
  );
  app.get(
    '/reports/customer-summary',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: customerSummaryQuery, response: { 200: customerSummaryResponse } } },
    controller.makeRunHandler('customer_summary'),
  );
  app.get(
    '/reports/quotation-register',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: quotationRegisterQuery, response: { 200: quotationRegisterResponse } } },
    controller.makeRunHandler('quotation_register'),
  );
  app.get(
    '/reports/agent-summary',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: agentSummaryQuery, response: { 200: agentSummaryResponse } } },
    controller.makeRunHandler('agent_summary'),
  );
  app.get(
    '/reports/agent-sales',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: agentSalesQuery, response: { 200: agentSalesResponse } } },
    controller.makeRunHandler('agent_sales'),
  );

  // T-1707: purchase registers. Declared key is the first view key; `reports.access.ts` adds `purchase.view`.
  app.get(
    '/reports/purchase-register',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: purchaseRegisterQuery, response: { 200: purchaseRegisterResponse } } },
    controller.makeRunHandler('purchase_register'),
  );
  app.get(
    '/reports/purchase-returns-register',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: purchaseReturnsRegisterQuery, response: { 200: purchaseReturnsRegisterResponse } } },
    controller.makeRunHandler('purchase_returns_register'),
  );
  app.get(
    '/reports/item-wise-purchases',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: itemWisePurchasesQuery, response: { 200: itemWisePurchasesResponse } } },
    controller.makeRunHandler('item_wise_purchases'),
  );
  app.get(
    '/reports/supplier-summary',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: supplierSummaryQuery, response: { 200: supplierSummaryResponse } } },
    controller.makeRunHandler('supplier_summary'),
  );

  // T-1707: expense reports; `reports.access.ts` adds `expenses.view`.
  app.get(
    '/reports/expense-register',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: expenseRegisterQuery, response: { 200: expenseRegisterResponse } } },
    controller.makeRunHandler('expense_register'),
  );
  app.get(
    '/reports/expense-category-summary',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: expenseCategorySummaryQuery, response: { 200: expenseCategorySummaryResponse } } },
    controller.makeRunHandler('expense_category_summary'),
  );
  // T-1710: payment tracking. Declared key is the first view key; `reports.access.ts` adds `sales.view` (receivables),
  // `purchase.view` (payables) or the side's key (due dates).
  app.get(
    '/reports/receivables',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: outstandingQuery, response: { 200: outstandingResponse } } },
    controller.makeRunHandler('receivables'),
  );
  app.get(
    '/reports/payables',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: outstandingQuery, response: { 200: outstandingResponse } } },
    controller.makeRunHandler('payables'),
  );
  app.get(
    '/reports/due-dates',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: dueDatesQuery, response: { 200: dueDatesResponse } } },
    controller.makeRunHandler('due_dates'),
  );

  // T-1711: party statement and the balance confirmation letter's data (Q-RPT-04 A). `reports.access.ts` maps both to the profit row (same keys as ledger_statement).
  app.get(
    '/reports/party-statement',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: partyStatementQuery, response: { 200: partyStatementResponse } } },
    controller.makeRunHandler('party_statement'),
  );
  app.get(
    '/reports/balance-confirmation',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: balanceConfirmationQuery, response: { 200: balanceConfirmationResponse } } },
    controller.makeRunHandler('balance_confirmation'),
  );

  // T-1712: payment reminders and follow-ups (their own files; each route declares its keys literally).
  await app.register(reportsRemindersRoutes);
  await app.register(reportsFollowUpsRoutes);
  await app.register(reportsCaFormatRoutes);
};
