import { chequeLayoutView, chequePrintView, signatureView } from '@books/shared';
import type { ChequeLayout, ChequePrintBody } from '@books/shared';

import { apiFetch, apiFetchBlob, type BlobDownload } from './client.js';
import { moduleGet, moduleSend } from './module-client.js';

/** What goes on paper: slips (T-6508), cheques (T-6509) and the signature on them (T-6510). */
interface PdfOptions {
  download?: boolean;
  signal?: AbortSignal;
}
const pdf = (path: string, { download, signal }: PdfOptions = {}): Promise<BlobDownload> => apiFetchBlob(path, download ? { download: 1 } : {}, signal);
const posted = (path: string, body: object): Promise<BlobDownload> => apiFetch<BlobDownload>(path, { method: 'POST', body, responseType: 'blob' });

export const fetchBankingPdf = (id: string, options?: PdfOptions) => pdf(`/banking/documents/${id}/pdf`, options);
export const fetchVoucherPdf = (id: string, options?: PdfOptions) => pdf(`/accounting/vouchers/${id}/pdf`, options);

export const getChequeLayout = (bankAccountId: string, signal?: AbortSignal) => moduleGet(`/banking/cheque-layouts/${bankAccountId}`, chequeLayoutView, {}, signal);
export const saveChequeLayout = (input: { bankAccountId: string; layout: ChequeLayout }) => moduleSend('PUT', `/banking/cheque-layouts/${input.bankAccountId}`, chequeLayoutView, { layout: input.layout });
export const fetchChequeSample = (layout: ChequeLayout) => posted('/banking/cheque-layouts/sample', { layout });
export const getChequePrint = (documentId: string, signal?: AbortSignal) => moduleGet(`/banking/cheques/${documentId}/print`, chequePrintView, {}, signal);
export const fetchCheque = (documentId: string, body: ChequePrintBody) => posted(`/banking/cheques/${documentId}/print`, body);

const SIGNATURE = '/settings/signature';
const form = (file: File, fields: Record<string, string> = {}): FormData => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  data.append('file', file);
  return data;
};
export const getSignature = (signal?: AbortSignal) => moduleGet(SIGNATURE, signatureView, {}, signal);
export const fetchSignatureImage = (signal?: AbortSignal) => apiFetchBlob(`${SIGNATURE}/image`, {}, signal);
export const uploadSignatureImage = (file: File) => moduleSend('PUT', `${SIGNATURE}/image`, signatureView, form(file));
export const removeSignatureImage = () => moduleSend('DELETE', `${SIGNATURE}/image`, signatureView);
export const uploadCertificate = (input: { file: File; password: string }) => moduleSend('PUT', `${SIGNATURE}/certificate`, signatureView, form(input.file, { password: input.password }));
export const removeCertificate = () => moduleSend('DELETE', `${SIGNATURE}/certificate`, signatureView);
