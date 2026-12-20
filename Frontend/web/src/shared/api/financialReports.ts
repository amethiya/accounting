import { balanceSheetResponse, cashBankBookResponse, cashFlowResponse, profitAndLossResponse, voucherRegisterResponse } from '@books/shared';
import type { BalanceSheetResponse, CashBankBookResponse, CashFlowResponse, ProfitAndLossResponse, VoucherRegisterResponse, VoucherType } from '@books/shared';
import type { z } from 'zod';

import { assertAccountingShape, buildAccountingQuery } from './accounting.js';
import { apiFetch } from './client.js';

/**
 * Typed calls for the books and financial statements (T-1703 #1-#3, T-1704 #1-#2): cash book, bank book,
 * journal register, Profit & Loss and Balance Sheet. Money is a decimal string end to end.
 */

export const financialReportKeys = {
  cashBook: (companyKey: string, params: object) => ['reports', companyKey, 'cash-book', params] as const,
  bankBook: (companyKey: string, params: object) => ['reports', companyKey, 'bank-book', params] as const,
  journal: (companyKey: string, params: object) => ['reports', companyKey, 'journal-register', params] as const,
  pnl: (companyKey: string, params: object) => ['reports', companyKey, 'profit-and-loss', params] as const,
  balanceSheet: (companyKey: string, params: object) => ['reports', companyKey, 'balance-sheet', params] as const,
  cashFlow: (companyKey: string, params: object) => ['reports', companyKey, 'cash-flow', params] as const,
};

async function get<T>(path: string, schema: z.ZodTypeAny): Promise<T> {
  const data = await apiFetch<T>(path);
  assertAccountingShape(`GET ${path}`, schema, data);
  return data;
}

export interface CashBankBookParams {
  dateFrom: string;
  dateTo: string;
  ledgerId?: string | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export function getCashBook(params: CashBankBookParams): Promise<CashBankBookResponse> {
  return get(`/reports/cash-book${buildAccountingQuery(params)}`, cashBankBookResponse);
}

export function getBankBook(params: CashBankBookParams): Promise<CashBankBookResponse> {
  return get(`/reports/bank-book${buildAccountingQuery(params)}`, cashBankBookResponse);
}

export interface JournalRegisterParams {
  dateFrom: string;
  dateTo: string;
  type?: VoucherType | undefined;
  includeVoided?: boolean | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export function getJournalRegister(params: JournalRegisterParams): Promise<VoucherRegisterResponse> {
  return get(`/reports/journal-register${buildAccountingQuery(params)}`, voucherRegisterResponse);
}

export interface ProfitAndLossParams {
  dateFrom: string;
  dateTo: string;
  columns?: 'total' | 'monthly' | undefined;
  showZero?: boolean | undefined;
}

export function getProfitAndLoss(params: ProfitAndLossParams): Promise<ProfitAndLossResponse> {
  return get(`/reports/profit-and-loss${buildAccountingQuery(params)}`, profitAndLossResponse);
}

export interface BalanceSheetParams {
  asOf: string;
  compareAsOf?: string | undefined;
  showZero?: boolean | undefined;
}

export function getBalanceSheet(params: BalanceSheetParams): Promise<BalanceSheetResponse> {
  return get(`/reports/balance-sheet${buildAccountingQuery(params)}`, balanceSheetResponse);
}

export interface CashFlowParams {
  dateFrom: string;
  dateTo: string;
  showZero?: boolean | undefined;
}

/** Cash flow statement, indirect method (T-1705 #1). */
export function getCashFlow(params: CashFlowParams): Promise<CashFlowResponse> {
  return get(`/reports/cash-flow${buildAccountingQuery(params)}`, cashFlowResponse);
}
