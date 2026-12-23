import {
  accountingSettingsView,
  carryForwardView,
  financialYearView,
  paginated,
  voucherDetailView,
  voucherSummaryView,
  voucherVersionView,
  voucherWriteView,
  yearEndOverview,
} from '@books/shared';
import type {
  AccountingSettingsView,
  CarryForwardView,
  CloseYearBody,
  CreateVoucherBody,
  FinancialYearView,
  Paginated,
  ReverseVoucherBody,
  SetBooksStartBody,
  SetPeriodLockBody,
  UpdateVoucherBody,
  VoidVoucherBody,
  VoucherDetailView,
  VoucherListQuery,
  VoucherSummaryView,
  VoucherVersionView,
  VoucherWriteView,
  YearEndOverview,
} from '@books/shared';
import { z } from 'zod';

import { apiFetch } from './client.js';
import { companyKeyFor } from './masters.js';

/**
 * Typed calls for the accounting API (T-0802 #1-#9 vouchers, #10-#13 settings and years). Shapes
 * are the shared Zod schemas' inferred types, checked against them in dev builds only (the same
 * convention as `masters.ts`). Money in every response is a decimal STRING and stays one.
 */

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

export function assertAccountingShape(path: string, schema: z.ZodTypeAny, data: unknown): void {
  if (!CONTRACT_CHECK_ENABLED) return;
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new Error(`shared/api/accounting*.ts: response for ${path} did not match the shared schema: ${result.error.message}`);
  }
}

/** Builds `?a=1&b=2` from defined values only; booleans go out as 'true' / 'false'. */
export function buildAccountingQuery(query: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

async function get<T>(path: string, schema: z.ZodTypeAny, companyId?: string): Promise<T> {
  const data = await apiFetch<T>(path, companyId ? { companyId } : {});
  assertAccountingShape(`GET ${path}`, schema, data);
  return data;
}

async function send<T>(
  method: 'POST' | 'PUT',
  path: string,
  body: unknown,
  schema: z.ZodTypeAny,
  idempotencyKey?: string,
  companyId?: string,
): Promise<T> {
  const data = await apiFetch<T>(path, {
    method,
    body,
    ...(companyId ? { companyId } : {}),
    ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
  });
  assertAccountingShape(`${method} ${path}`, schema, data);
  return data;
}

export type VoucherListParams = Partial<VoucherListQuery>;

export function listVouchers(query: VoucherListParams = {}): Promise<Paginated<VoucherSummaryView>> {
  return get(`/accounting/vouchers${buildAccountingQuery(query)}`, paginated(voucherSummaryView));
}

/** `companyId` is the practice review screen's per-request company (T-1102 D2). */
export function getVoucher(id: string, companyId?: string): Promise<VoucherDetailView> {
  return get(`/accounting/vouchers/${id}`, voucherDetailView, companyId);
}

export function getVoucherHistory(id: string): Promise<VoucherVersionView[]> {
  return get(`/accounting/vouchers/${id}/history`, z.array(voucherVersionView));
}

/** Draft or post in one call; `idempotencyKey` makes a double click or a retry create one voucher (T-0802 D9). */
export function createVoucher(body: CreateVoucherBody, idempotencyKey: string): Promise<VoucherWriteView> {
  return send('POST', '/accounting/vouchers', body, voucherWriteView, idempotencyKey);
}

export function updateVoucher(id: string, body: UpdateVoucherBody, companyId?: string): Promise<VoucherWriteView> {
  return send('PUT', `/accounting/vouchers/${id}`, body, voucherWriteView, undefined, companyId);
}

export function postDraftVoucher(id: string, expectedVersion: number): Promise<VoucherWriteView> {
  return send('POST', `/accounting/vouchers/${id}/post`, { expectedVersion }, voucherWriteView);
}

export function discardDraftVoucher(id: string, expectedVersion: number): Promise<VoucherWriteView> {
  return send('POST', `/accounting/vouchers/${id}/discard`, { expectedVersion }, voucherWriteView);
}

export function voidVoucher(id: string, body: VoidVoucherBody): Promise<VoucherWriteView> {
  return send('POST', `/accounting/vouchers/${id}/void`, body, voucherWriteView);
}

export function reverseVoucher(id: string, body: ReverseVoucherBody, idempotencyKey: string): Promise<VoucherWriteView> {
  return send('POST', `/accounting/vouchers/${id}/reverse`, body, voucherWriteView, idempotencyKey);
}

// ------------------------------------------------------- years and settings

export function listFinancialYears(): Promise<FinancialYearView[]> {
  return get('/accounting/financial-years', z.array(financialYearView));
}

export function getAccountingSettings(): Promise<AccountingSettingsView> {
  return get('/accounting/settings', accountingSettingsView);
}

export function setBooksStartDate(body: SetBooksStartBody): Promise<AccountingSettingsView> {
  return send('PUT', '/accounting/settings/books-start', body, accountingSettingsView);
}

export function setPeriodLock(body: SetPeriodLockBody): Promise<AccountingSettingsView> {
  return send('PUT', '/accounting/settings/period-lock', body, accountingSettingsView);
}

// ---------------------------------------------------- year-end closing (T-2001, T-2002)

const yearPath = (financialYearId: string) => `/accounting/financial-years/${financialYearId}`;

export function getYearEndOverview(financialYearId: string): Promise<YearEndOverview> {
  return get(`${yearPath(financialYearId)}/year-end`, yearEndOverview);
}

export function closeFinancialYear(financialYearId: string, body: CloseYearBody): Promise<YearEndOverview> {
  return send('POST', `${yearPath(financialYearId)}/close`, body, yearEndOverview);
}

export function reopenFinancialYear(financialYearId: string, reason: string): Promise<YearEndOverview> {
  return send('POST', `${yearPath(financialYearId)}/reopen`, { reason }, yearEndOverview);
}

export function getCarryForward(financialYearId: string): Promise<CarryForwardView> {
  return get(`${yearPath(financialYearId)}/carry-forward`, carryForwardView);
}

/**
 * Query keys for the whole accounting area. `accountingKeys.all` is the root `QueryProvider`
 * clears on a company change and every write invalidates, because one voucher write changes the
 * lists, the books and the balances at once.
 */
export const accountingKeys = {
  all: (companyKey: string) => ['accounting', companyKey] as const,
  vouchers: (companyKey: string, query: VoucherListParams) => ['accounting', companyKey, 'vouchers', query] as const,
  voucher: (companyKey: string, id: string) => ['accounting', companyKey, 'voucher', id] as const,
  history: (companyKey: string, id: string) => ['accounting', companyKey, 'history', id] as const,
  years: (companyKey: string) => ['accounting', companyKey, 'years'] as const,
  yearEnd: (companyKey: string, id: string) => ['accounting', companyKey, 'year-end', id] as const,
  carryForward: (companyKey: string, id: string) => ['accounting', companyKey, 'carry-forward', id] as const,
  settings: (companyKey: string) => ['accounting', companyKey, 'settings'] as const,
  dayBook: (companyKey: string, query: object) => ['accounting', companyKey, 'day-book', query] as const,
  statement: (companyKey: string, ledgerId: string, query: object) =>
    ['accounting', companyKey, 'statement', ledgerId, query] as const,
  balances: (companyKey: string, query: object) => ['accounting', companyKey, 'balances', query] as const,
  trialBalance: (companyKey: string, query: object) => ['accounting', companyKey, 'trial-balance', query] as const,
};

export { companyKeyFor };

/** Keeps the previous page on screen while the next one loads, but never across a company switch. */
export function keepPreviousAccountingData(companyKey: string) {
  return <T>(previousData: T | undefined, previousQuery: { queryKey: readonly unknown[] } | undefined): T | undefined =>
    previousQuery?.queryKey[1] === companyKey ? previousData : undefined;
}
