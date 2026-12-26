import {
  fundFlowResponse,
  gstPaymentRegisterResponse,
  itcRegisterResponse,
  lateInterestResponse,
  rcmRegisterResponse,
  stockSpeedResponse,
  agentSalesResponse,
  agentSummaryResponse,
  customerSummaryResponse,
  expenseCategorySummaryResponse,
  expenseRegisterResponse,
  itemWisePurchasesResponse,
  itemWiseSalesResponse,
  purchaseRegisterResponse,
  purchaseReturnsRegisterResponse,
  quotationRegisterResponse,
  salesRegisterResponse,
  salesReturnsRegisterResponse,
  interestChargesSummaryResponse,
  statementCategorySummaryResponse,
  supplierSummaryResponse,
} from '@books/shared';
import type {
  FundFlowResponse,
  GstPaymentRegisterResponse,
  ItcRegisterQuery,
  ItcRegisterResponse,
  LateInterestQuery,
  LateInterestResponse,
  RcmRegisterResponse,
  StockSpeedQuery,
  StockSpeedResponse,
  InterestChargesSummaryResponse,
  StatementCategorySummaryQuery,
  StatementCategorySummaryResponse,
  AgentSalesQuery,
  AgentSalesResponse,
  AgentSummaryQuery,
  AgentSummaryResponse,
  CustomerSummaryQuery,
  CustomerSummaryResponse,
  ExpenseCategorySummaryQuery,
  ExpenseCategorySummaryResponse,
  ExpenseRegisterQuery,
  ExpenseRegisterResponse,
  ItemWisePurchasesQuery,
  ItemWisePurchasesResponse,
  ItemWiseSalesQuery,
  ItemWiseSalesResponse,
  PurchaseRegisterQuery,
  PurchaseRegisterResponse,
  PurchaseReturnsRegisterQuery,
  PurchaseReturnsRegisterResponse,
  QuotationRegisterQuery,
  QuotationRegisterResponse,
  SalesRegisterQuery,
  SalesRegisterResponse,
  SalesReturnsRegisterQuery,
  SalesReturnsRegisterResponse,
  SupplierSummaryQuery,
  SupplierSummaryResponse,
} from '@books/shared';
import type { z } from 'zod';

import { assertAccountingShape, buildAccountingQuery } from './accounting.js';
import { apiFetch } from './client.js';

/**
 * Typed calls for the sales, purchase and expense registers (T-1706 #1-#5, T-1707 #1-#6). Money and quantities
 * stay decimal strings end to end; the page never sums them (totals come from the response).
 */

/** What a page controls; the schema defaults (`groupBy`, `sort`, `includeVoided`) fill the rest on the server. */
type Params<Q> = Partial<Omit<Q, 'dateFrom' | 'dateTo'>> & { dateFrom: string; dateTo: string };
type Lean<Q> = { [K in keyof Params<Q>]?: Params<Q>[K] | undefined };

export const registerReportKeys = {
  list: (companyKey: string, report: string, params: object) => ['reports', companyKey, 'register', report, params] as const,
};

async function get<T>(path: string, schema: z.ZodTypeAny, params: object): Promise<T> {
  const full = `${path}${buildAccountingQuery(params)}`;
  const data = await apiFetch<T>(full);
  assertAccountingShape(`GET ${path}`, schema, data);
  return data;
}

export type SalesRegisterParams = Lean<SalesRegisterQuery>;
export type SalesReturnsRegisterParams = Lean<SalesReturnsRegisterQuery>;
export type ItemWiseSalesParams = Lean<ItemWiseSalesQuery>;
export type AgentSummaryParams = Lean<AgentSummaryQuery>;
export type AgentSalesParams = Lean<AgentSalesQuery>;
export type CustomerSummaryParams = Lean<CustomerSummaryQuery>;
export type QuotationRegisterParams = Lean<QuotationRegisterQuery>;
export type PurchaseRegisterParams = Lean<PurchaseRegisterQuery>;
export type PurchaseReturnsRegisterParams = Lean<PurchaseReturnsRegisterQuery>;
export type ItemWisePurchasesParams = Lean<ItemWisePurchasesQuery>;
export type SupplierSummaryParams = Lean<SupplierSummaryQuery>;
export type ExpenseRegisterParams = Lean<ExpenseRegisterQuery>;
export type ExpenseCategorySummaryParams = Lean<ExpenseCategorySummaryQuery>;

export const getSalesRegister = (p: SalesRegisterParams) => get<SalesRegisterResponse>('/reports/sales-register', salesRegisterResponse, p);
export const getSalesReturnsRegister = (p: SalesReturnsRegisterParams) =>
  get<SalesReturnsRegisterResponse>('/reports/sales-returns-register', salesReturnsRegisterResponse, p);
export const getItemWiseSales = (p: ItemWiseSalesParams) => get<ItemWiseSalesResponse>('/reports/item-wise-sales', itemWiseSalesResponse, p);
export const getAgentSummary = (p: AgentSummaryParams) => get<AgentSummaryResponse>('/reports/agent-summary', agentSummaryResponse, p);
export const getAgentSales = (p: AgentSalesParams) => get<AgentSalesResponse>('/reports/agent-sales', agentSalesResponse, p);
export const getCustomerSummary = (p: CustomerSummaryParams) => get<CustomerSummaryResponse>('/reports/customer-summary', customerSummaryResponse, p);
export const getQuotationRegister = (p: QuotationRegisterParams) =>
  get<QuotationRegisterResponse>('/reports/quotation-register', quotationRegisterResponse, p);
export const getPurchaseRegister = (p: PurchaseRegisterParams) =>
  get<PurchaseRegisterResponse>('/reports/purchase-register', purchaseRegisterResponse, p);
export const getPurchaseReturnsRegister = (p: PurchaseReturnsRegisterParams) =>
  get<PurchaseReturnsRegisterResponse>('/reports/purchase-returns-register', purchaseReturnsRegisterResponse, p);
export const getItemWisePurchases = (p: ItemWisePurchasesParams) =>
  get<ItemWisePurchasesResponse>('/reports/item-wise-purchases', itemWisePurchasesResponse, p);
export const getSupplierSummary = (p: SupplierSummaryParams) => get<SupplierSummaryResponse>('/reports/supplier-summary', supplierSummaryResponse, p);
export const getExpenseRegister = (p: ExpenseRegisterParams) => get<ExpenseRegisterResponse>('/reports/expense-register', expenseRegisterResponse, p);
export const getExpenseCategorySummary = (p: ExpenseCategorySummaryParams) =>
  get<ExpenseCategorySummaryResponse>('/reports/expense-category-summary', expenseCategorySummaryResponse, p);

// ---------------------------------------------------------------- tax-filing support (T-2004)

export type StatementCategorySummaryParams = Lean<StatementCategorySummaryQuery>;
export interface InterestChargesSummaryParams {
  dateFrom: string;
  dateTo: string;
  /** Comma-separated ledger ids; left out, the server picks the ledgers by name. */
  ledgerIds?: string;
}
export const getStatementCategorySummary = (p: StatementCategorySummaryParams) =>
  get<StatementCategorySummaryResponse>('/reports/statement-category-summary', statementCategorySummaryResponse, p);
export const getInterestChargesSummary = (p: InterestChargesSummaryParams) =>
  get<InterestChargesSummaryResponse>('/reports/interest-charges-summary', interestChargesSummaryResponse, p);

// ---------------------------------------------------------------- fund flow, late interest, GST registers, stock speed (T-6701 to T-6705)

interface Range {
  dateFrom: string;
  dateTo: string;
}
export type FundFlowParams = Range & { showZero?: boolean };
export type LateInterestParams = Lean<LateInterestQuery>;
export type ItcRegisterParams = Lean<ItcRegisterQuery>;
export type StockSpeedParams = Lean<StockSpeedQuery>;
export const getFundFlow = (p: FundFlowParams) => get<FundFlowResponse>('/reports/fund-flow', fundFlowResponse, p);
export const getLateInterest = (p: LateInterestParams) => get<LateInterestResponse>('/reports/late-payment-interest', lateInterestResponse, p);
export const getRcmRegister = (p: Range) => get<RcmRegisterResponse>('/reports/rcm-register', rcmRegisterResponse, p);
export const getItcRegister = (p: ItcRegisterParams) => get<ItcRegisterResponse>('/reports/itc-register', itcRegisterResponse, p);
export const getGstPaymentRegister = (p: Range) => get<GstPaymentRegisterResponse>('/reports/gst-payment-register', gstPaymentRegisterResponse, p);
export const getStockSpeed = (p: StockSpeedParams) => get<StockSpeedResponse>('/inventory/reports/speed', stockSpeedResponse, p);
