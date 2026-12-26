import {
  customerStanding,
  priceHistoryResponse,
  conversionCandidatesView,
  recurringProfileDetail,
  recurringProfileView,
  recurringRunNowResponse,
  createCreditNoteResponse,
  salesCreditNoteListResponse,
  salesDefaultsView,
  salesDocumentDetail,
  salesInvoiceListResponse,
  salesTcsOptions,
  salesWriteResponse,
} from '@books/shared';
import type {
  CustomerStanding,
  PriceHistoryResponse,
  ConversionBody,
  ConversionCandidatesView,
  CreateInvoiceBody,
  CreditNoteBody,
  CreditNoteKind,
  CreditNoteListQuery,
  InvoiceListQuery,
  SettlePrefill,
  Paginated,
  RecurringListQuery,
  RecurringProfileBody,
  RecurringProfileDetail,
  RecurringProfileView,
  RecurringRunNowResponse,
  SalesDefaultsView,
  SalesDocumentDetail,
  SalesDocType,
  SalesDocumentSummary,
  SalesIssue,
  UpdateInvoiceBody,
} from '@books/shared';
import type { z } from 'zod';

import { buildAccountingQuery } from './accounting.js';
import { apiFetch } from './client.js';

/**
 * Typed calls for the Sales invoices (T-1302 #1-#9; later M5 tickets append their types). Shapes are the shared Zod
 * schemas' inferred types, checked against them in dev builds only (the `settings.ts` convention). Money, rates and
 * quantities are decimal STRINGS and stay strings. The company is the session's active company (`X-Company-Id`), or
 * the review screen's client through the optional `companyId` of a call (HANDOFF section 9.8).
 */

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) {
      throw new Error(`shared/api/sales.ts: ${what} did not match the shared schema: ${result.error.message}`);
    }
  }
  return raw as z.infer<S>;
}

const forCompany = (companyId: string | undefined): { companyId?: string } => (companyId ? { companyId } : {});

export type SalesInvoiceListParams = Partial<Omit<InvoiceListQuery, 'page' | 'pageSize'>> & { page?: number | undefined; pageSize?: number | undefined };

/** A write's answer: the saved document plus the warnings the server computed. */
export interface SalesWrite {
  document: SalesDocumentDetail;
  warnings: SalesIssue[];
}

const BASE = '/sales/invoices';
const path = (id?: string, action?: string): string => `${BASE}${id ? `/${encodeURIComponent(id)}` : ''}${action ? `/${action}` : ''}`;

/** What the item sold for or cost before: the newest bill to this party, and the latest bills of everyone (T-6503). */
export async function getSalesPriceHistory(itemId: string, partyId: string | null, signal?: AbortSignal, companyId?: string): Promise<PriceHistoryResponse> {
  const raw = await apiFetch<unknown>(`/sales/price-history?itemId=${itemId}${partyId ? `&partyId=${partyId}` : ''}`, { signal, ...forCompany(companyId) });
  return checked(priceHistoryResponse, raw, 'GET /sales/price-history');
}

/** What a customer owes today, and how much of it is late. */
export async function getCustomerStanding(customerId: string, signal?: AbortSignal, companyId?: string): Promise<CustomerStanding> {
  const raw = await apiFetch<unknown>(`/sales/customer-standing?customerId=${customerId}`, { signal, ...forCompany(companyId) });
  return checked(customerStanding, raw, 'GET /sales/customer-standing');
}

export async function getSalesDefaults(signal?: AbortSignal, companyId?: string): Promise<SalesDefaultsView> {
  const raw = await apiFetch<unknown>('/sales/defaults', { signal, ...forCompany(companyId) });
  return checked(salesDefaultsView, raw, 'GET /sales/defaults');
}

/** T-6707: the kinds of sale that carry TCS, with this customer's rate on this date. */
export async function getSalesTcsOptions(customerId: string, date: string, signal?: AbortSignal, companyId?: string) {
  const url = `/sales/tcs-options${buildAccountingQuery({ customerId, date })}`;
  return checked(salesTcsOptions, await apiFetch<unknown>(url, { signal, ...forCompany(companyId) }), `GET ${url}`);
}

export async function listInvoices(params: SalesInvoiceListParams, signal?: AbortSignal): Promise<Paginated<SalesDocumentSummary>> {
  const url = `${BASE}${buildAccountingQuery(params)}`;
  const raw = await apiFetch<unknown>(url, { signal });
  return checked(salesInvoiceListResponse, raw, `GET ${url}`) as Paginated<SalesDocumentSummary>;
}

export async function getInvoice(id: string, signal?: AbortSignal, companyId?: string): Promise<SalesDocumentDetail> {
  const raw = await apiFetch<unknown>(path(id), { signal, ...forCompany(companyId) });
  return checked(salesDocumentDetail, raw, `GET ${path(id)}`);
}

/** The body the entry form builds: header and lines, inputs only (the server computes every amount). */
export type InvoiceWriteBody = Omit<CreateInvoiceBody, 'post' | 'confirmed'>;

export async function createInvoice(body: InvoiceWriteBody, idempotencyKey?: string): Promise<SalesWrite> {
  const raw = await apiFetch<unknown>(BASE, { method: 'POST', body: { ...body, post: false }, ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}) });
  return checked(salesWriteResponse, raw, `POST ${BASE}`) as SalesWrite;
}

export async function updateInvoice(id: string, body: InvoiceWriteBody, expectedVersion: number, companyId?: string): Promise<SalesWrite> {
  const payload: UpdateInvoiceBody = { ...body, expectedVersion };
  const raw = await apiFetch<unknown>(path(id), { method: 'PUT', body: payload, ...forCompany(companyId) });
  return checked(salesWriteResponse, raw, `PUT ${path(id)}`) as SalesWrite;
}

/** Posts a saved draft. `confirmed: true` is the explicit confirmation (HANDOFF section 9.4). */
export async function postInvoice(id: string, expectedVersion: number): Promise<SalesWrite> {
  const raw = await apiFetch<unknown>(path(id, 'post'), { method: 'POST', body: { expectedVersion, confirmed: true } });
  return checked(salesWriteResponse, raw, `POST ${path(id, 'post')}`) as SalesWrite;
}

export async function discardInvoice(id: string, expectedVersion: number): Promise<SalesDocumentDetail> {
  const raw = await apiFetch<{ document: SalesDocumentDetail }>(path(id, 'discard'), { method: 'POST', body: { expectedVersion } });
  return raw.document;
}

export async function voidInvoice(id: string, expectedVersion: number, reason: string): Promise<SalesWrite> {
  const raw = await apiFetch<unknown>(path(id, 'void'), { method: 'POST', body: { expectedVersion, reason } });
  return checked(salesWriteResponse, raw, `POST ${path(id, 'void')}`) as SalesWrite;
}

export async function copyInvoice(id: string): Promise<SalesDocumentDetail> {
  const raw = await apiFetch<{ document: SalesDocumentDetail }>(path(id, 'copy'), { method: 'POST', body: {} });
  return raw.document;
}

// ------------------------------------------------------------------ quotations, orders, challans (T-1304 #1-#11)

/** The document types that are issued, not posted; they share one set of calls (T-1304 D1). */
export type SalesOrderLikeType = 'quotation' | 'proforma_invoice' | 'sales_order' | 'delivery_challan';

/** The URL segment of each sales document type: `/api/v1/sales/<segment>` and `/sales/<segment>` in the app. */
export const SALES_SEGMENT = {
  sales_invoice: 'invoices',
  quotation: 'quotations',
  proforma_invoice: 'proformas',
  sales_order: 'orders',
  delivery_challan: 'challans',
} as const satisfies Partial<Record<SalesDocType, string>>;
export type SalesSegmentType = keyof typeof SALES_SEGMENT;

const docPath = (type: SalesSegmentType, id?: string, action?: string): string =>
  `/sales/${SALES_SEGMENT[type]}${id ? `/${encodeURIComponent(id)}` : ''}${action ? `/${action}` : ''}`;

export type SalesDocumentListParams = SalesInvoiceListParams & { derivedStatus?: string | undefined };

/** The body the entry form builds for any type: the invoice body, plus `validUntil` for a quotation or a proforma. */
export type SalesDocumentWriteBody = InvoiceWriteBody & { validUntil?: string | null };

export async function listSalesDocuments(type: SalesSegmentType, params: SalesDocumentListParams, signal?: AbortSignal): Promise<Paginated<SalesDocumentSummary>> {
  const url = `${docPath(type)}${buildAccountingQuery(params)}`;
  const raw = await apiFetch<unknown>(url, { signal });
  return checked(salesInvoiceListResponse, raw, `GET ${url}`) as Paginated<SalesDocumentSummary>;
}

export async function getSalesDocument(type: SalesSegmentType, id: string, signal?: AbortSignal, companyId?: string): Promise<SalesDocumentDetail> {
  const raw = await apiFetch<unknown>(docPath(type, id), { signal, ...forCompany(companyId) });
  return checked(salesDocumentDetail, raw, `GET ${docPath(type, id)}`);
}

export async function createSalesDocument(type: SalesSegmentType, body: SalesDocumentWriteBody, idempotencyKey?: string): Promise<SalesWrite> {
  const url = docPath(type);
  const payload = type === 'sales_invoice' ? { ...body, post: false } : { ...body, issue: false };
  const raw = await apiFetch<unknown>(url, { method: 'POST', body: payload, ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}) });
  return checked(salesWriteResponse, raw, `POST ${url}`) as SalesWrite;
}

export async function updateSalesDocument(type: SalesSegmentType, id: string, body: SalesDocumentWriteBody, expectedVersion: number, companyId?: string): Promise<SalesWrite> {
  const raw = await apiFetch<unknown>(docPath(type, id), { method: 'PUT', body: { ...body, expectedVersion }, ...forCompany(companyId) });
  return checked(salesWriteResponse, raw, `PUT ${docPath(type, id)}`) as SalesWrite;
}

/** Issues a saved quotation, order or challan (T-1304 #5). The caller has shown the confirmation first. */
export async function issueSalesDocument(type: SalesOrderLikeType, id: string, expectedVersion: number): Promise<SalesWrite> {
  const raw = await apiFetch<unknown>(docPath(type, id, 'issue'), { method: 'POST', body: { expectedVersion } });
  return checked(salesWriteResponse, raw, `POST ${docPath(type, id, 'issue')}`) as SalesWrite;
}

export async function discardSalesDocument(type: SalesSegmentType, id: string, expectedVersion: number): Promise<SalesDocumentDetail> {
  const raw = await apiFetch<{ document: SalesDocumentDetail }>(docPath(type, id, 'discard'), { method: 'POST', body: { expectedVersion } });
  return raw.document;
}

export async function voidSalesDocument(type: SalesSegmentType, id: string, expectedVersion: number, reason: string): Promise<SalesWrite> {
  const raw = await apiFetch<unknown>(docPath(type, id, 'void'), { method: 'POST', body: { expectedVersion, reason } });
  return checked(salesWriteResponse, raw, `POST ${docPath(type, id, 'void')}`) as SalesWrite;
}

export type QuotationOutcomeValue = 'open' | 'accepted' | 'declined';

/** T-1304 #8: mark an issued quotation accepted, declined, or open again. */
export async function setQuotationOutcome(id: string, outcome: QuotationOutcomeValue, expectedVersion: number): Promise<SalesDocumentDetail> {
  const raw = await apiFetch<{ document: SalesDocumentDetail }>(docPath('quotation', id, 'outcome'), { method: 'POST', body: { outcome, expectedVersion } });
  return raw.document;
}

/** T-1304 #9: close an order early (with an optional reason), or reopen it. */
export async function closeSalesOrder(id: string, expectedVersion: number, reason?: string): Promise<SalesDocumentDetail> {
  const raw = await apiFetch<{ document: SalesDocumentDetail }>(docPath('sales_order', id, 'close'), { method: 'POST', body: { expectedVersion, ...(reason ? { reason } : {}) } });
  return raw.document;
}

export async function reopenSalesOrder(id: string, expectedVersion: number): Promise<SalesDocumentDetail> {
  const raw = await apiFetch<{ document: SalesDocumentDetail }>(docPath('sales_order', id, 'reopen'), { method: 'POST', body: { expectedVersion } });
  return raw.document;
}

/** T-1304 #10: creates a draft of the target type from one or more issued sources. */
export async function convertSalesDocuments(body: ConversionBody): Promise<SalesWrite> {
  const raw = await apiFetch<unknown>('/sales/conversions', { method: 'POST', body });
  return checked(salesWriteResponse, raw, 'POST /sales/conversions') as SalesWrite;
}

/** T-1304 #11: the issued documents of one customer that can feed the target type, with the quantity still open on each line. */
export async function getConversionCandidates(targetType: ConversionBody['targetType'], customerId: string, signal?: AbortSignal): Promise<ConversionCandidatesView> {
  const url = `/sales/conversions/candidates${buildAccountingQuery({ targetType, customerId })}`;
  const raw = await apiFetch<unknown>(url, { signal });
  return checked(conversionCandidatesView, raw, `GET ${url}`);
}

// ------------------------------------------------------------------ credit notes (T-1305 #1-#7)

const CN = '/sales/credit-notes';
const cnPath = (id?: string, action?: string): string => `${CN}${id ? `/${encodeURIComponent(id)}` : ''}${action ? `/${action}` : ''}`;

export type CreditNoteListParams = Partial<Omit<CreditNoteListQuery, 'page' | 'pageSize'>> & { page?: number | undefined; pageSize?: number | undefined };

export async function listCreditNotes(params: CreditNoteListParams, signal?: AbortSignal): Promise<Paginated<SalesDocumentSummary>> {
  const url = `${CN}${buildAccountingQuery(params)}`;
  const raw = await apiFetch<unknown>(url, { signal });
  return checked(salesCreditNoteListResponse, raw, `GET ${url}`) as Paginated<SalesDocumentSummary>;
}

export async function getCreditNote(id: string, signal?: AbortSignal, companyId?: string): Promise<SalesDocumentDetail> {
  const raw = await apiFetch<unknown>(cnPath(id), { signal, ...forCompany(companyId) });
  return checked(salesDocumentDetail, raw, `GET ${cnPath(id)}`);
}

/** T-1305 #3: starts a credit note draft from a posted invoice. A return is prefilled with every remaining line. */
export async function createCreditNoteFromInvoice(invoiceId: string, kind: CreditNoteKind): Promise<SalesWrite> {
  const url = `/sales/invoices/${encodeURIComponent(invoiceId)}/credit-note`;
  const raw = await apiFetch<unknown>(url, { method: 'POST', body: { kind } });
  return checked(salesWriteResponse, raw, `POST ${url}`) as SalesWrite;
}

/** A settlement credit note draft and how closely its total met the requested amount (`prefill` is null only without `settleAmount`). */
export interface SettleCreditNoteWrite extends SalesWrite {
  prefill: SettlePrefill;
}

/** T-4214 D3 (T-4204): a draft adjustment credit note that settles `settleAmount` (a short payment, kasar) split across the invoice lines. */
export async function createSettlementCreditNote(invoiceId: string, settleAmount: string, reason: string): Promise<SettleCreditNoteWrite> {
  const url = `/sales/invoices/${encodeURIComponent(invoiceId)}/credit-note`;
  const raw = await apiFetch<unknown>(url, { method: 'POST', body: { kind: 'adjustment', settleAmount, reason } });
  return checked(createCreditNoteResponse, raw, `POST ${url}`) as SettleCreditNoteWrite;
}

export async function updateCreditNote(id: string, body: CreditNoteBody, expectedVersion: number, companyId?: string): Promise<SalesWrite> {
  const raw = await apiFetch<unknown>(cnPath(id), { method: 'PUT', body: { ...body, expectedVersion }, ...forCompany(companyId) });
  return checked(salesWriteResponse, raw, `PUT ${cnPath(id)}`) as SalesWrite;
}

export async function postCreditNote(id: string, expectedVersion: number): Promise<SalesWrite> {
  const raw = await apiFetch<unknown>(cnPath(id, 'post'), { method: 'POST', body: { expectedVersion, confirmed: true } });
  return checked(salesWriteResponse, raw, `POST ${cnPath(id, 'post')}`) as SalesWrite;
}

export async function discardCreditNote(id: string, expectedVersion: number): Promise<SalesDocumentDetail> {
  const raw = await apiFetch<{ document: SalesDocumentDetail }>(cnPath(id, 'discard'), { method: 'POST', body: { expectedVersion } });
  return raw.document;
}

export async function voidCreditNote(id: string, expectedVersion: number, reason: string): Promise<SalesWrite> {
  const raw = await apiFetch<unknown>(cnPath(id, 'void'), { method: 'POST', body: { expectedVersion, reason } });
  return checked(salesWriteResponse, raw, `POST ${cnPath(id, 'void')}`) as SalesWrite;
}

// ------------------------------------------------------------------ recurring invoices (T-1306 #1-#6)

const RC = '/sales/recurring';
const rcPath = (id?: string, action?: string): string => `${RC}${id ? `/${encodeURIComponent(id)}` : ''}${action ? `/${action}` : ''}`;

export type RecurringListParams = Partial<Omit<RecurringListQuery, 'page' | 'pageSize'>> & { page?: number | undefined; pageSize?: number | undefined };

export async function listRecurringProfiles(params: RecurringListParams, signal?: AbortSignal): Promise<Paginated<RecurringProfileView>> {
  const url = `${RC}${buildAccountingQuery(params)}`;
  const raw = await apiFetch<{ data: unknown[] }>(url, { signal });
  if (CONTRACT_CHECK_ENABLED) for (const row of raw.data) checked(recurringProfileView, row, `GET ${url} row`);
  return raw as unknown as Paginated<RecurringProfileView>;
}

export async function getRecurringProfile(id: string, signal?: AbortSignal): Promise<RecurringProfileDetail> {
  const raw = await apiFetch<unknown>(rcPath(id), { signal });
  return checked(recurringProfileDetail, raw, `GET ${rcPath(id)}`);
}

export async function createRecurringProfile(body: RecurringProfileBody): Promise<RecurringProfileView> {
  const raw = await apiFetch<{ profile: RecurringProfileView }>(RC, { method: 'POST', body });
  return raw.profile;
}

export async function updateRecurringProfile(id: string, body: RecurringProfileBody, expectedVersion: number): Promise<RecurringProfileView> {
  const raw = await apiFetch<{ profile: RecurringProfileView }>(rcPath(id), { method: 'PUT', body: { ...body, expectedVersion } });
  return raw.profile;
}

export type RecurringLifecycleAction = 'pause' | 'resume' | 'end';

export async function changeRecurringProfile(id: string, action: RecurringLifecycleAction, expectedVersion: number, catchUp?: boolean): Promise<RecurringProfileView> {
  const body = action === 'resume' ? { expectedVersion, ...(catchUp ? { catchUp: true } : {}) } : { expectedVersion };
  const raw = await apiFetch<{ profile: RecurringProfileView }>(rcPath(id, action), { method: 'POST', body });
  return raw.profile;
}

export async function runRecurringNow(id: string): Promise<RecurringRunNowResponse> {
  const raw = await apiFetch<unknown>(rcPath(id, 'run-now'), { method: 'POST', body: {} });
  return checked(recurringRunNowResponse, raw, `POST ${rcPath(id, 'run-now')}`);
}

/**
 * Every key starts `['sales', <company key>]`, so the tenant cache drop on a context switch removes the family and two
 * companies never share an entry. The document type is the third segment (T-1311 D2) so T-1312/T-1313 append theirs.
 */
export const salesKeys = {
  all: ['sales'] as const,
  company: (companyKey: string) => ['sales', companyKey] as const,
  prices: (companyKey: string, itemId: string, partyId: string) => ['sales', companyKey, 'price-history', itemId, partyId] as const,
  standing: (companyKey: string, customerId: string) => ['sales', companyKey, 'standing', customerId] as const,
  defaults: (companyKey: string) => ['sales', companyKey, 'defaults'] as const,
  list: (companyKey: string, type: string, params: object) => ['sales', companyKey, type, 'list', params] as const,
  detail: (companyKey: string, type: string, id: string) => ['sales', companyKey, type, 'detail', id] as const,
};
