import {
  dayBookResponse,
  ledgerBalancesResponse,
  ledgerStatementResponse,
  trialBalanceResponse,
} from '@books/shared';
import type {
  DayBookResponse,
  LedgerBalancesQuery,
  LedgerBalancesResponse,
  LedgerStatementResponse,
  TrialBalanceResponse,
  VoucherType,
} from '@books/shared';
import type { z } from 'zod';

import { assertAccountingShape, buildAccountingQuery } from './accounting.js';
import { apiFetch } from './client.js';

/** Typed calls for the books (T-0802 #14-#17): day book, ledger statement, ledger balances, trial balance. Money stays a decimal string. */

async function get<T>(path: string, schema: z.ZodTypeAny): Promise<T> {
  const data = await apiFetch<T>(path);
  assertAccountingShape(`GET ${path}`, schema, data);
  return data;
}

export interface DayBookParams {
  dateFrom: string;
  dateTo: string;
  type?: VoucherType | undefined;
  includeVoided?: boolean | undefined;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export function getDayBook(params: DayBookParams): Promise<DayBookResponse> {
  return get(`/accounting/day-book${buildAccountingQuery(params)}`, dayBookResponse);
}

export interface LedgerStatementParams {
  dateFrom: string;
  dateTo: string;
  page?: number | undefined;
  pageSize?: number | undefined;
}

export function getLedgerStatement(ledgerId: string, params: LedgerStatementParams): Promise<LedgerStatementResponse> {
  return get(`/accounting/ledgers/${ledgerId}/statement${buildAccountingQuery(params)}`, ledgerStatementResponse);
}

export type LedgerBalancesParams = Partial<LedgerBalancesQuery> & { asOf: string };

export function getLedgerBalances(params: LedgerBalancesParams): Promise<LedgerBalancesResponse> {
  return get(`/accounting/ledger-balances${buildAccountingQuery(params)}`, ledgerBalancesResponse);
}

export interface TrialBalanceParams {
  dateFrom: string;
  dateTo: string;
  view?: 'group' | 'ledger' | undefined;
  showZero?: boolean | undefined;
}

export function getTrialBalance(params: TrialBalanceParams): Promise<TrialBalanceResponse> {
  return get(`/accounting/trial-balance${buildAccountingQuery(params)}`, trialBalanceResponse);
}
