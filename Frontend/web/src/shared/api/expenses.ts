import {
  expenseDefaultsView,
  expenseDetail,
  expenseListResponse,
  expenseReceiptListResponse,
  expenseReceiptResponse,
  expenseRecurringDetail,
  expenseRecurringListResponse,
  expenseRecurringResponse,
  expenseRecurringRunNowResponse,
  expenseWriteResponse,
} from '@books/shared';
import type {
  ExpenseBody,
  ExpenseDefaultsView,
  ExpenseDetail,
  ExpenseIssue,
  ExpenseListQuery,
  ExpenseReceiptListQuery,
  ExpenseReceiptListResponse,
  ExpenseRecurringBody,
  ExpenseRecurringDetail,
  ExpenseRecurringListQuery,
  ExpenseRecurringView,
  ExpenseReceiptView,
  ExpenseSummary,
  Paginated,
} from '@books/shared';
import type { z } from 'zod';

import { buildAccountingQuery } from './accounting.js';
import { apiFetch, apiFetchBlob } from './client.js';
import type { BlobDownload } from './client.js';

/**
 * Typed calls for Expenses (T-1503 #1-#8; T-1512 and T-1513 append receipts and recurring profiles here).
 * Shapes are the shared Zod schemas' inferred types, checked against them in dev builds only (the `purchase.ts` convention).
 * Money, rates and quantities are decimal STRINGS and stay strings. The company is the session's active company
 * (`X-Company-Id`), or the review screen's client through the optional `companyId` of a call (HANDOFF section 9.8).
 */

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) {
      throw new Error(`shared/api/expenses.ts: ${what} did not match the shared schema: ${result.error.message}`);
    }
  }
  return raw as z.infer<S>;
}

const forCompany = (companyId: string | undefined): { companyId?: string } => (companyId ? { companyId } : {});

export type ExpenseListParams = Partial<Omit<ExpenseListQuery, 'page' | 'pageSize'>> & {
  page?: number | undefined;
  pageSize?: number | undefined;
};

/** A write's answer: the saved expense plus the warnings the server computed. */
export interface ExpenseWrite {
  expense: ExpenseDetail;
  warnings: ExpenseIssue[];
}

/** The body the entry form builds: header and lines, inputs only (the server computes every amount). */
export type ExpenseWriteBody = Omit<ExpenseBody, 'receiptIds'> & { receiptIds?: string[] | undefined };

const path = (id?: string, action?: string): string => `/expenses${id ? `/${encodeURIComponent(id)}` : ''}${action ? `/${action}` : ''}`;

export async function getExpenseDefaults(signal?: AbortSignal, companyId?: string): Promise<ExpenseDefaultsView> {
  const raw = await apiFetch<unknown>('/expenses/defaults', { signal, ...forCompany(companyId) });
  return checked(expenseDefaultsView, raw, 'GET /expenses/defaults');
}

export async function listExpenses(params: ExpenseListParams, signal?: AbortSignal): Promise<Paginated<ExpenseSummary>> {
  const url = `${path()}${buildAccountingQuery(params)}`;
  const raw = await apiFetch<unknown>(url, { signal });
  return checked(expenseListResponse, raw, `GET ${url}`) as Paginated<ExpenseSummary>;
}

export async function getExpense(id: string, signal?: AbortSignal, companyId?: string): Promise<ExpenseDetail> {
  const raw = await apiFetch<unknown>(path(id), { signal, ...forCompany(companyId) });
  return checked(expenseDetail, raw, `GET ${path(id)}`);
}

export async function createExpense(body: ExpenseWriteBody, idempotencyKey?: string): Promise<ExpenseWrite> {
  const raw = await apiFetch<unknown>(path(), {
    method: 'POST',
    body: { ...body, post: false },
    ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
  });
  return checked(expenseWriteResponse, raw, `POST ${path()}`) as ExpenseWrite;
}

export async function updateExpense(id: string, body: ExpenseWriteBody, expectedVersion: number, companyId?: string): Promise<ExpenseWrite> {
  const raw = await apiFetch<unknown>(path(id), { method: 'PUT', body: { ...body, expectedVersion }, ...forCompany(companyId) });
  return checked(expenseWriteResponse, raw, `PUT ${path(id)}`) as ExpenseWrite;
}

/** Posts a saved draft. `confirmed: true` is the explicit confirmation (HANDOFF section 9.4). */
export async function postExpense(id: string, expectedVersion: number): Promise<ExpenseWrite> {
  const raw = await apiFetch<unknown>(path(id, 'post'), { method: 'POST', body: { expectedVersion, confirmed: true } });
  return checked(expenseWriteResponse, raw, `POST ${path(id, 'post')}`) as ExpenseWrite;
}

export async function discardExpense(id: string, expectedVersion: number): Promise<ExpenseDetail> {
  const raw = await apiFetch<{ expense: ExpenseDetail }>(path(id, 'discard'), { method: 'POST', body: { expectedVersion } });
  return raw.expense;
}

export async function voidExpense(id: string, expectedVersion: number, reason: string): Promise<ExpenseWrite> {
  const raw = await apiFetch<unknown>(path(id, 'void'), { method: 'POST', body: { expectedVersion, reason } });
  return checked(expenseWriteResponse, raw, `POST ${path(id, 'void')}`) as ExpenseWrite;
}

// ---------------------------------------------------------------------------------------------- receipts (T-1512, T-1505 #1-#7)

/** What the Receipts tab may filter by. `linked` is a boolean on the wire; `uploadedBy` is `me` or an uploader's id (Q-EXP-12 A: the inbox is company-wide). */
export type ReceiptListParams = Partial<Omit<ExpenseReceiptListQuery, 'page' | 'pageSize' | 'sort' | 'order'>> & {
  page?: number | undefined;
  pageSize?: number | undefined;
};

const receiptPath = (id?: string, action?: string): string => `/expenses/receipts${id ? `/${encodeURIComponent(id)}` : ''}${action ? `/${action}` : ''}`;

/**
 * Uploads one receipt (multipart). `expenseId`, when given, must be appended BEFORE the file (the API streams the file
 * straight to storage). The browser sets the multipart boundary itself; `signal` aborts the upload.
 */
export async function uploadReceipt(file: File, options: { expenseId?: string | undefined; signal?: AbortSignal | undefined } = {}): Promise<ExpenseReceiptView> {
  const form = new FormData();
  if (options.expenseId) form.append('expenseId', options.expenseId);
  form.append('file', file, file.name);
  const raw = await apiFetch<unknown>(receiptPath(), { method: 'POST', body: form, signal: options.signal });
  return (checked(expenseReceiptResponse, raw, `POST ${receiptPath()}`) as { receipt: ExpenseReceiptView }).receipt;
}

export async function listReceipts(params: ReceiptListParams, signal?: AbortSignal): Promise<ExpenseReceiptListResponse> {
  const url = `${receiptPath()}${buildAccountingQuery(params)}`;
  const raw = await apiFetch<unknown>(url, { signal });
  return checked(expenseReceiptListResponse, raw, `GET ${url}`) as ExpenseReceiptListResponse;
}

export async function getReceipt(id: string, signal?: AbortSignal, companyId?: string): Promise<ExpenseReceiptView> {
  const raw = await apiFetch<unknown>(receiptPath(id), { signal, ...forCompany(companyId) });
  return (checked(expenseReceiptResponse, raw, `GET ${receiptPath(id)}`) as { receipt: ExpenseReceiptView }).receipt;
}

/** The stored file as a blob, for the preview (inline) or a save (`download`). */
export function getReceiptContent(id: string, download = false, signal?: AbortSignal, companyId?: string): Promise<BlobDownload> {
  return apiFetchBlob(receiptPath(id, 'content'), { download: download ? '1' : '0' }, signal, companyId);
}

export async function retryReceipt(id: string): Promise<ExpenseReceiptView> {
  const raw = await apiFetch<unknown>(receiptPath(id, 'retry'), { method: 'POST', body: {} });
  return (checked(expenseReceiptResponse, raw, `POST ${receiptPath(id, 'retry')}`) as { receipt: ExpenseReceiptView }).receipt;
}

export async function unlinkReceipt(id: string): Promise<ExpenseReceiptView> {
  const raw = await apiFetch<unknown>(receiptPath(id, 'unlink'), { method: 'POST', body: {} });
  return (checked(expenseReceiptResponse, raw, `POST ${receiptPath(id, 'unlink')}`) as { receipt: ExpenseReceiptView }).receipt;
}

export async function removeReceipt(id: string): Promise<void> {
  await apiFetch<unknown>(receiptPath(id), { method: 'DELETE' });
}

// ---------------------------------------------------------------------------------------------- recurring profiles (T-1513, T-1506 #1-#6)

export type ExpenseRecurringListParams = Partial<Omit<ExpenseRecurringListQuery, 'page' | 'pageSize'>> & {
  page?: number | undefined;
  pageSize?: number | undefined;
};

export type ExpenseRecurringAction = 'pause' | 'resume' | 'end';

/** What Run now answers: the profile as it is now and the drafts this run created. */
export interface ExpenseRecurringRun {
  profile: ExpenseRecurringView;
  generated: Array<{ id: string; date: string }>;
}

const recurringPath = (id?: string, action?: string): string => `/expenses/recurring${id ? `/${encodeURIComponent(id)}` : ''}${action ? `/${action}` : ''}`;

export async function listExpenseRecurring(params: ExpenseRecurringListParams, signal?: AbortSignal): Promise<Paginated<ExpenseRecurringView>> {
  const url = `${recurringPath()}${buildAccountingQuery(params)}`;
  const raw = await apiFetch<unknown>(url, { signal });
  return checked(expenseRecurringListResponse, raw, `GET ${url}`) as Paginated<ExpenseRecurringView>;
}

export async function getExpenseRecurring(id: string, signal?: AbortSignal): Promise<ExpenseRecurringDetail> {
  const raw = await apiFetch<unknown>(recurringPath(id), { signal });
  return checked(expenseRecurringDetail, raw, `GET ${recurringPath(id)}`);
}

export async function createExpenseRecurring(body: ExpenseRecurringBody): Promise<ExpenseRecurringView> {
  const raw = await apiFetch<unknown>(recurringPath(), { method: 'POST', body });
  return (checked(expenseRecurringResponse, raw, `POST ${recurringPath()}`) as { profile: ExpenseRecurringView }).profile;
}

export async function updateExpenseRecurring(id: string, body: ExpenseRecurringBody, expectedVersion: number): Promise<ExpenseRecurringView> {
  const raw = await apiFetch<unknown>(recurringPath(id), { method: 'PUT', body: { ...body, expectedVersion } });
  return (checked(expenseRecurringResponse, raw, `PUT ${recurringPath(id)}`) as { profile: ExpenseRecurringView }).profile;
}

/** Pause, resume (optionally `catchUp`) or end a profile. */
export async function changeExpenseRecurring(id: string, action: ExpenseRecurringAction, expectedVersion: number, catchUp?: boolean): Promise<ExpenseRecurringView> {
  const raw = await apiFetch<unknown>(recurringPath(id, action), {
    method: 'POST',
    body: { expectedVersion, ...(action === 'resume' && catchUp ? { catchUp: true } : {}) },
  });
  return (checked(expenseRecurringResponse, raw, `POST ${recurringPath(id, action)}`) as { profile: ExpenseRecurringView }).profile;
}

export async function runExpenseRecurringNow(id: string): Promise<ExpenseRecurringRun> {
  const raw = await apiFetch<unknown>(recurringPath(id, 'run-now'), { method: 'POST', body: {} });
  return checked(expenseRecurringRunNowResponse, raw, `POST ${recurringPath(id, 'run-now')}`) as ExpenseRecurringRun;
}

/**
 * Every key starts `['expenses', <company key>]`, so the tenant cache drop on a context switch removes the family and two
 * companies never share an entry (T-1511 D2).
 */
export const expenseKeys = {
  all: ['expenses'] as const,
  company: (companyKey: string) => ['expenses', companyKey] as const,
  defaults: (companyKey: string) => ['expenses', companyKey, 'defaults'] as const,
  list: (companyKey: string, params: object) => ['expenses', companyKey, 'list', params] as const,
  detail: (companyKey: string, id: string) => ['expenses', companyKey, 'detail', id] as const,
  receipts: (companyKey: string) => ['expenses', companyKey, 'receipts'] as const,
  receiptList: (companyKey: string, params: object) => ['expenses', companyKey, 'receipts', 'list', params] as const,
  receipt: (companyKey: string, id: string) => ['expenses', companyKey, 'receipts', 'one', id] as const,
  recurringList: (companyKey: string, params: object) => ['expenses', companyKey, 'recurring', 'list', params] as const,
  recurring: (companyKey: string, id: string) => ['expenses', companyKey, 'recurring', 'one', id] as const,
};
