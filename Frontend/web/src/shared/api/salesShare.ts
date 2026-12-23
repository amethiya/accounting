import { invoiceShareLink, invoiceShareQueued, invoiceShareView, revokeInvoiceSharesResponse, sharedInvoice } from '@books/shared';
import type {
  CreateInvoiceShareBody,
  EmailInvoiceShareBody,
  InvoiceShareLink,
  InvoiceShareQueued,
  InvoiceShareView,
  RevokeInvoiceSharesResponse,
  SharedInvoice,
} from '@books/shared';
import type { z } from 'zod';

import { apiFetch } from './client.js';
import type { BlobDownload } from './client.js';

/**
 * Sharing an invoice (M23) and the customer's side of it. A link is returned once and never stored here; the public calls
 * carry the token in the body and send no company header, whoever is signed in.
 */

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (import.meta.env.DEV) {
    const result = schema.safeParse(raw);
    if (!result.success) throw new Error(`shared/api/salesShare.ts: ${what} did not match the shared schema: ${result.error.message}`);
  }
  return raw as z.infer<S>;
}

const pathOf = (invoiceId: string): string => `/sales/invoices/${encodeURIComponent(invoiceId)}/share`;

export const salesShareKeys = {
  view: (companyKey: string, invoiceId: string) => ['sales-share', companyKey, invoiceId] as const,
};

export async function fetchInvoiceShare(invoiceId: string, signal?: AbortSignal): Promise<InvoiceShareView> {
  return checked(invoiceShareView, await apiFetch<unknown>(pathOf(invoiceId), { signal }), 'share view');
}

export async function createInvoiceShare(invoiceId: string, channel: CreateInvoiceShareBody['channel']): Promise<InvoiceShareLink> {
  return checked(invoiceShareLink, await apiFetch<unknown>(pathOf(invoiceId), { method: 'POST', body: { channel } }), 'share link');
}

export async function emailInvoiceShare(invoiceId: string, body: EmailInvoiceShareBody): Promise<InvoiceShareQueued> {
  return checked(invoiceShareQueued, await apiFetch<unknown>(`${pathOf(invoiceId)}/email`, { method: 'POST', body }), 'share email');
}

export async function revokeInvoiceShares(invoiceId: string): Promise<RevokeInvoiceSharesResponse> {
  return checked(revokeInvoiceSharesResponse, await apiFetch<unknown>(`${pathOf(invoiceId)}/revoke`, { method: 'POST' }), 'revoke');
}

export async function lookupSharedInvoice(token: string, signal?: AbortSignal): Promise<SharedInvoice> {
  return checked(sharedInvoice, await apiFetch<unknown>('/public/shared-invoice/lookup', { method: 'POST', body: { token }, acting: null, signal }), 'shared invoice');
}

export function fetchSharedInvoicePdf(token: string): Promise<BlobDownload> {
  return apiFetch<BlobDownload>('/public/shared-invoice/pdf', { method: 'POST', body: { token }, acting: null, responseType: 'blob' });
}
