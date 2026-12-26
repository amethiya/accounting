import {
  priceHistoryResponse,
  createDebitNoteResponse,
  purchaseAttachmentListResponse,
  purchaseAttachmentResponse,
  purchaseBillListResponse,
  purchaseConversionCandidatesView,
  purchaseDefaultsView,
  purchaseDocumentDetail,
  purchaseWriteResponse,
} from '@books/shared';
import type {
  PriceHistoryResponse,
  BillBody,
  BillListQuery,
  DebitNoteBody,
  DebitNoteKind,
  Paginated,
  PurchaseAttachmentView,
  SettlePrefill,
  PurchaseConversionBody,
  PurchaseConversionCandidatesView,
  PurchaseOrderBody,
  PurchaseDefaultsView,
  PurchaseDocumentDetail,
  PurchaseDocumentSummary,
  PurchaseIssue,
} from '@books/shared';
import type { z } from 'zod';

import { buildAccountingQuery } from './accounting.js';
import { apiFetch } from './client.js';
import type { BlobDownload } from './client.js';

/**
 * Typed calls for Purchase bills (T-1402 #1-#8; later M6 tickets append orders, debit notes and attachments here).
 * Shapes are the shared Zod schemas' inferred types, checked against them in dev builds only (the `sales.ts` convention).
 * Money, rates and quantities are decimal STRINGS and stay strings. The company is the session's active company
 * (`X-Company-Id`), or the review screen's client through the optional `companyId` of a call (HANDOFF section 9.8).
 */

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) {
      throw new Error(`shared/api/purchase.ts: ${what} did not match the shared schema: ${result.error.message}`);
    }
  }
  return raw as z.infer<S>;
}

const forCompany = (companyId: string | undefined): { companyId?: string } => (companyId ? { companyId } : {});

export type PurchaseListParams = Partial<Omit<BillListQuery, 'page' | 'pageSize'>> & {
  page?: number | undefined;
  pageSize?: number | undefined;
  /** Orders only: the fulfilment filter (T-1404 #1). */
  derivedStatus?: string | undefined;
  /** Debit notes only: Purchase return or Value adjustment (T-1405 #1). */
  kind?: DebitNoteKind | undefined;
};

/** A write's answer: the saved document plus the warnings the server computed. */
export interface PurchaseWrite {
  document: PurchaseDocumentDetail;
  warnings: PurchaseIssue[];
}

/** The URL segment of each purchase document type. */
export const PURCHASE_SEGMENT = { purchase_bill: 'bills', purchase_order: 'orders', debit_note: 'debit-notes' } as const;
export type PurchaseSegmentType = keyof typeof PURCHASE_SEGMENT;

const docPath = (type: PurchaseSegmentType, id?: string, action?: string): string =>
  `/purchase/${PURCHASE_SEGMENT[type]}${id ? `/${encodeURIComponent(id)}` : ''}${action ? `/${action}` : ''}`;

/** What the item sold for or cost before: the newest bill to this party, and the latest bills of everyone (T-6503). */
export async function getPurchasePriceHistory(itemId: string, partyId: string | null, signal?: AbortSignal, companyId?: string): Promise<PriceHistoryResponse> {
  const raw = await apiFetch<unknown>(`/purchase/price-history?itemId=${itemId}${partyId ? `&partyId=${partyId}` : ''}`, { signal, ...forCompany(companyId) });
  return checked(priceHistoryResponse, raw, 'GET /purchase/price-history');
}

export async function getPurchaseDefaults(signal?: AbortSignal, companyId?: string): Promise<PurchaseDefaultsView> {
  const raw = await apiFetch<unknown>('/purchase/defaults', { signal, ...forCompany(companyId) });
  return checked(purchaseDefaultsView, raw, 'GET /purchase/defaults');
}

export async function listPurchaseDocuments(type: PurchaseSegmentType, params: PurchaseListParams, signal?: AbortSignal): Promise<Paginated<PurchaseDocumentSummary>> {
  const url = `${docPath(type)}${buildAccountingQuery(params)}`;
  const raw = await apiFetch<unknown>(url, { signal });
  return checked(purchaseBillListResponse, raw, `GET ${url}`) as Paginated<PurchaseDocumentSummary>;
}

export async function getPurchaseDocument(type: PurchaseSegmentType, id: string, signal?: AbortSignal, companyId?: string): Promise<PurchaseDocumentDetail> {
  const raw = await apiFetch<unknown>(docPath(type, id), { signal, ...forCompany(companyId) });
  return checked(purchaseDocumentDetail, raw, `GET ${docPath(type, id)}`);
}

/** The body the entry form builds: header and lines, inputs only (the server computes every amount). */
export type BillWriteBody = BillBody;

export async function createBill(body: BillWriteBody, idempotencyKey?: string): Promise<PurchaseWrite> {
  const raw = await apiFetch<unknown>(docPath('purchase_bill'), {
    method: 'POST',
    body: { ...body, post: false },
    ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
  });
  return checked(purchaseWriteResponse, raw, `POST ${docPath('purchase_bill')}`) as PurchaseWrite;
}

export async function updateBill(id: string, body: BillWriteBody, expectedVersion: number, companyId?: string): Promise<PurchaseWrite> {
  const raw = await apiFetch<unknown>(docPath('purchase_bill', id), { method: 'PUT', body: { ...body, expectedVersion }, ...forCompany(companyId) });
  return checked(purchaseWriteResponse, raw, `PUT ${docPath('purchase_bill', id)}`) as PurchaseWrite;
}

/** Posts a saved draft. `confirmed: true` is the explicit confirmation (HANDOFF section 9.4). */
export async function postBill(id: string, expectedVersion: number): Promise<PurchaseWrite> {
  const raw = await apiFetch<unknown>(docPath('purchase_bill', id, 'post'), { method: 'POST', body: { expectedVersion, confirmed: true } });
  return checked(purchaseWriteResponse, raw, `POST ${docPath('purchase_bill', id, 'post')}`) as PurchaseWrite;
}

export async function discardPurchaseDocument(type: PurchaseSegmentType, id: string, expectedVersion: number): Promise<PurchaseDocumentDetail> {
  const raw = await apiFetch<{ document: PurchaseDocumentDetail }>(docPath(type, id, 'discard'), { method: 'POST', body: { expectedVersion } });
  return raw.document;
}

export async function voidPurchaseDocument(type: PurchaseSegmentType, id: string, expectedVersion: number, reason: string): Promise<PurchaseWrite> {
  const raw = await apiFetch<unknown>(docPath(type, id, 'void'), { method: 'POST', body: { expectedVersion, reason } });
  return checked(purchaseWriteResponse, raw, `POST ${docPath(type, id, 'void')}`) as PurchaseWrite;
}

// ------------------------------------------------------------------ purchase orders and conversions (T-1404 #3-#10)

/** The body the order form builds: the header, the lines, Expected date and Terms (inputs only). */
export type OrderWriteBody = PurchaseOrderBody;

export async function createPurchaseOrder(body: OrderWriteBody, idempotencyKey?: string): Promise<PurchaseWrite> {
  const raw = await apiFetch<unknown>(docPath('purchase_order'), {
    method: 'POST',
    body: { ...body, issue: false },
    ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
  });
  return checked(purchaseWriteResponse, raw, `POST ${docPath('purchase_order')}`) as PurchaseWrite;
}

export async function updatePurchaseOrder(id: string, body: OrderWriteBody, expectedVersion: number, companyId?: string): Promise<PurchaseWrite> {
  const raw = await apiFetch<unknown>(docPath('purchase_order', id), { method: 'PUT', body: { ...body, expectedVersion }, ...forCompany(companyId) });
  return checked(purchaseWriteResponse, raw, `PUT ${docPath('purchase_order', id)}`) as PurchaseWrite;
}

/** Issues a saved draft order: numbers it. The UI asks for the caller's explicit confirmation first (HANDOFF section 9.4). */
export async function issuePurchaseOrder(id: string, expectedVersion: number): Promise<PurchaseWrite> {
  const raw = await apiFetch<unknown>(docPath('purchase_order', id, 'issue'), { method: 'POST', body: { expectedVersion } });
  return checked(purchaseWriteResponse, raw, `POST ${docPath('purchase_order', id, 'issue')}`) as PurchaseWrite;
}

export async function closePurchaseOrder(id: string, expectedVersion: number, reason?: string): Promise<PurchaseDocumentDetail> {
  const raw = await apiFetch<{ document: PurchaseDocumentDetail }>(docPath('purchase_order', id, 'close'), {
    method: 'POST',
    body: { expectedVersion, ...(reason ? { reason } : {}) },
  });
  return raw.document;
}

export async function reopenPurchaseOrder(id: string, expectedVersion: number): Promise<PurchaseDocumentDetail> {
  const raw = await apiFetch<{ document: PurchaseDocumentDetail }>(docPath('purchase_order', id, 'reopen'), { method: 'POST', body: { expectedVersion } });
  return raw.document;
}

/** Issued, open orders of one supplier with the remaining quantity per line (the "Bill from orders" picker). */
export async function getConversionCandidates(supplierId: string, signal?: AbortSignal): Promise<PurchaseConversionCandidatesView> {
  const url = `/purchase/conversions/candidates?supplierId=${encodeURIComponent(supplierId)}`;
  const raw = await apiFetch<unknown>(url, { signal });
  return checked(purchaseConversionCandidatesView, raw, `GET ${url}`);
}

/** Creates a bill draft from one or more orders; the answer is the new draft. */
export async function createPurchaseConversion(body: PurchaseConversionBody, idempotencyKey?: string): Promise<PurchaseWrite> {
  const raw = await apiFetch<unknown>('/purchase/conversions', {
    method: 'POST',
    body,
    ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
  });
  return checked(purchaseWriteResponse, raw, 'POST /purchase/conversions') as PurchaseWrite;
}

// ------------------------------------------------------------------ debit notes (T-1405 #1-#7)

/** The body the debit note form builds: date, kind, reason, notes and the lines (each points at a bill line). */
export type DebitNoteWriteBody = DebitNoteBody;

/** `POST /purchase/bills/:id/debit-note`: starts a draft from a posted bill; a return is prefilled with every line's remaining quantity. */
export async function createDebitNoteFromBill(billId: string, kind: DebitNoteKind): Promise<PurchaseWrite> {
  const url = `${docPath('purchase_bill', billId)}/debit-note`;
  const raw = await apiFetch<unknown>(url, { method: 'POST', body: { kind } });
  return checked(purchaseWriteResponse, raw, `POST ${url}`) as PurchaseWrite;
}

/** A settlement debit note draft and how closely its total met the requested amount. */
export interface SettleDebitNoteWrite extends PurchaseWrite {
  prefill: SettlePrefill;
}

/** T-4214 D3 (T-4204): a draft adjustment debit note that settles `settleAmount` (a short payment to the supplier) split across the bill lines. */
export async function createSettlementDebitNote(billId: string, settleAmount: string, reason: string): Promise<SettleDebitNoteWrite> {
  const url = `${docPath('purchase_bill', billId)}/debit-note`;
  const raw = await apiFetch<unknown>(url, { method: 'POST', body: { kind: 'adjustment', settleAmount, reason } });
  return checked(createDebitNoteResponse, raw, `POST ${url}`) as SettleDebitNoteWrite;
}

export async function updateDebitNote(id: string, body: DebitNoteWriteBody, expectedVersion: number, companyId?: string): Promise<PurchaseWrite> {
  const raw = await apiFetch<unknown>(docPath('debit_note', id), { method: 'PUT', body: { ...body, expectedVersion }, ...forCompany(companyId) });
  return checked(purchaseWriteResponse, raw, `PUT ${docPath('debit_note', id)}`) as PurchaseWrite;
}

/** Posts a saved debit note draft (`confirmed: true` is the explicit confirmation, HANDOFF section 9.4). */
export async function postDebitNote(id: string, expectedVersion: number): Promise<PurchaseWrite> {
  const raw = await apiFetch<unknown>(docPath('debit_note', id, 'post'), { method: 'POST', body: { expectedVersion, confirmed: true } });
  return checked(purchaseWriteResponse, raw, `POST ${docPath('debit_note', id, 'post')}`) as PurchaseWrite;
}

// ------------------------------------------------------------------ attachments (T-1406 #1-#4)

const attachmentsPath = (documentId: string, attachmentId?: string, action?: string): string =>
  `/purchase/documents/${encodeURIComponent(documentId)}/attachments${attachmentId ? `/${encodeURIComponent(attachmentId)}` : ''}${action ? `/${action}` : ''}`;

export async function listPurchaseAttachments(documentId: string, signal?: AbortSignal, companyId?: string): Promise<PurchaseAttachmentView[]> {
  const raw = await apiFetch<unknown>(attachmentsPath(documentId), { signal, ...forCompany(companyId) });
  return checked(purchaseAttachmentListResponse, raw, `GET ${attachmentsPath(documentId)}`).items;
}

/** One request per file: multipart, field `file`. */
export async function uploadPurchaseAttachment(documentId: string, file: File, companyId?: string): Promise<PurchaseAttachmentView> {
  const form = new FormData();
  form.append('file', file);
  const raw = await apiFetch<unknown>(attachmentsPath(documentId), { method: 'POST', body: form, ...forCompany(companyId) });
  return checked(purchaseAttachmentResponse, raw, `POST ${attachmentsPath(documentId)}`).attachment;
}

export async function deletePurchaseAttachment(documentId: string, attachmentId: string, companyId?: string): Promise<void> {
  await apiFetch<unknown>(attachmentsPath(documentId, attachmentId), { method: 'DELETE', ...forCompany(companyId) });
}

/** The file's bytes through the authenticated client (the API needs the bearer token and the company header). */
export function fetchPurchaseAttachmentContent(documentId: string, attachmentId: string, options: { download?: boolean; signal?: AbortSignal; companyId?: string } = {}): Promise<BlobDownload> {
  const path = `${attachmentsPath(documentId, attachmentId, 'content')}${options.download ? '?download=1' : ''}`;
  return apiFetch<BlobDownload>(path, { responseType: 'blob', signal: options.signal, ...forCompany(options.companyId) });
}

export type PurchasePdfType = 'purchase_order' | 'purchase_bill' | 'debit_note';

/**
 * The PDF of a purchase order, bill or debit note (T-1407, T-6508). Needs the bearer token and company header, so it is fetched
 * as a blob. `download` asks for an attachment; its Content-Disposition filename is on the result.
 */
export function fetchPurchasePdf(type: PurchasePdfType, id: string, options: { download?: boolean; signal?: AbortSignal; companyId?: string } = {}): Promise<BlobDownload> {
  const path = `${docPath(type, id, 'pdf')}${options.download ? '?download=1' : ''}`;
  return apiFetch<BlobDownload>(path, { responseType: 'blob', signal: options.signal, ...forCompany(options.companyId) });
}

/**
 * Every key starts `['purchase', <company key>]`, so the tenant cache drop on a context switch removes the family and two
 * companies never share an entry. The document type is the third segment (T-1411 D2).
 */
export const purchaseKeys = {
  all: ['purchase'] as const,
  company: (companyKey: string) => ['purchase', companyKey] as const,
  prices: (companyKey: string, itemId: string, partyId: string) => ['purchase', companyKey, 'price-history', itemId, partyId] as const,
  defaults: (companyKey: string) => ['purchase', companyKey, 'defaults'] as const,
  list: (companyKey: string, type: string, params: object) => ['purchase', companyKey, type, 'list', params] as const,
  detail: (companyKey: string, type: string, id: string) => ['purchase', companyKey, type, 'detail', id] as const,
  candidates: (companyKey: string, supplierId: string) => ['purchase', companyKey, 'conversion-candidates', supplierId] as const,
  attachments: (companyKey: string, documentId: string) => ['purchase', companyKey, 'attachments', documentId] as const,
};
