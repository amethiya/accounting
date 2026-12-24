import type { Paginated, PurchaseDocumentDetail, PurchaseDocumentSummary, SalesDocumentDetail, SalesDocumentSummary, SettlementStatus, SettlementView } from '@books/shared';

import { getBill, getInvoice, listBills, listInvoices, openAmounts } from '../../shared/api/endpoints';
import type { DocumentListParams } from '../../shared/api/endpoints';
import type { Tone } from '../../shared/ui';

export type DocumentKind = 'bill' | 'invoice';
export const isDocumentKind = (value: unknown): value is DocumentKind => value === 'bill' || value === 'invoice';

export type Summary = PurchaseDocumentSummary | SalesDocumentSummary;
export type Detail = PurchaseDocumentDetail | SalesDocumentDetail;

/** What is paid of a posted document. Without it the document is still shown, only not whether it is paid. */
export const settlementsOf = async (kind: DocumentKind, documents: readonly Summary[], signal?: AbortSignal): Promise<Map<string, SettlementView>> => {
  const ids = documents.filter((d) => d.status === 'posted').map((d) => d.id);
  if (ids.length === 0) return new Map();
  const { items } = await openAmounts(kind, ids, signal);
  return new Map(items.map((s) => [s.targetId, s]));
};

export type Listed = Summary & { settlement?: SettlementView | undefined };
export async function listDocuments(kind: DocumentKind, params: DocumentListParams, signal?: AbortSignal): Promise<Paginated<Listed>> {
  const page: Paginated<Summary> = await (kind === 'bill' ? listBills(params, signal) : listInvoices(params, signal));
  const settled = await settlementsOf(kind, page.data, signal).catch(() => new Map<string, SettlementView>());
  return { ...page, data: page.data.map((d) => ({ ...d, settlement: settled.get(d.id) })) };
}
export const getDocument = (kind: DocumentKind, id: string, signal?: AbortSignal): Promise<Detail> =>
  kind === 'bill' ? getBill(id, signal) : getInvoice(id, signal);

export const partyOf = (d: Summary): string => ('customer' in d ? d.customer.name : d.supplier.name);
export const isBill = (d: Detail): d is PurchaseDocumentDetail => d.docType === 'purchase_bill';

/** A draft that is with a reviewer, or came back from one, says so instead of "Draft", as on the web. */
export function shownStatus(d: Pick<Summary, 'status' | 'review'>): string {
  if (d.status !== 'draft') return d.status;
  if (d.review?.state === 'submitted') return 'pending_review';
  return d.review?.state === 'returned' ? 'returned' : 'draft';
}

const TONES: Record<string, Tone> = { posted: 'success', issued: 'info', pending_review: 'info', returned: 'warning', voided: 'danger' };
export const statusTone = (status: string): Tone => TONES[status] ?? 'neutral';
export const settlementTone: Record<SettlementStatus, Tone> = { unpaid: 'info', partly_paid: 'warning', paid: 'success', credit: 'neutral' };
export const statusEnum = (kind: DocumentKind): string => (kind === 'bill' ? 'purchaseDocStatus' : 'salesDocStatus');
