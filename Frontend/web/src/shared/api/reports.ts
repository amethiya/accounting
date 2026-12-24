import { itrPackInfo, reportCatalogResponse } from '@books/shared';
import type { ItrPackInfo, ReportCatalogResponse, ReportExportFormat } from '@books/shared';

import { assertAccountingShape } from './accounting.js';
import { apiFetch } from './client.js';
import type { BlobDownload } from './client.js';
import { i18n } from '../i18n/instance.js';

/**
 * Typed calls for the reports API (T-1701 #1-#3 catalogue and favourites, T-1702 #1-#4 export and print).
 * Export and print are POSTs that answer with a file, so they go through `apiFetch` with `responseType: 'blob'`.
 * The files are built on the server; nothing here reads them or touches money.
 */

export const reportKeys = {
  all: (companyKey: string) => ['reports', companyKey] as const,
  catalog: (companyKey: string) => ['reports', companyKey, 'catalog'] as const,
  itrPack: (companyKey: string, financialYearId: string) => ['reports', companyKey, 'itr-pack', financialYearId] as const,
};

export async function getReportCatalog(): Promise<ReportCatalogResponse> {
  const data = await apiFetch<ReportCatalogResponse>('/reports/catalog');
  assertAccountingShape('GET /reports/catalog', reportCatalogResponse, data);
  return data;
}

export function setReportFavourite(key: string, favourite: boolean): Promise<void> {
  return apiFetch<void>(`/reports/favourites/${encodeURIComponent(key)}`, { method: favourite ? 'PUT' : 'DELETE' });
}

/** D9: the file is labelled in the language the user sees, so the UI language is sent explicitly (a browser's own Accept-Language is not the app's setting). */
function languageHeaders(): Record<string, string> {
  const lng = i18n.language;
  return { 'Accept-Language': !lng || lng === 'pseudo' ? 'en' : lng };
}

function base(key: string, stock: boolean): string {
  return `/reports${stock ? '/stock' : ''}/${encodeURIComponent(key)}`;
}

/** `confirmed: true` is only ever sent from the export dialog's Download button (HANDOFF 9.4). */
export function exportReport(
  key: string,
  stock: boolean,
  format: ReportExportFormat,
  params: Record<string, unknown>,
): Promise<BlobDownload> {
  return apiFetch<BlobDownload>(`${base(key, stock)}/export`, {
    method: 'POST',
    body: { format, params, confirmed: true },
    responseType: 'blob',
    headers: languageHeaders(),
  });
}

export function printReport(key: string, stock: boolean, params: Record<string, unknown>): Promise<BlobDownload> {
  return apiFetch<BlobDownload>(`${base(key, stock)}/print`, {
    method: 'POST',
    body: { params },
    responseType: 'blob',
    headers: languageHeaders(),
  });
}

/** T-2005 #1: what the income-tax workbook of one year would hold, and its last downloads. */
export async function getItrPackInfo(financialYearId: string): Promise<ItrPackInfo> {
  const data = await apiFetch<ItrPackInfo>(`/reports/itr-pack?financialYearId=${encodeURIComponent(financialYearId)}`);
  assertAccountingShape('GET /reports/itr-pack', itrPackInfo, data);
  return data;
}

export interface ItrPackExportRequest {
  financialYearId: string;
  sections: string[];
  interestLedgerIds?: string[];
}

/** `confirmed: true` is only ever sent from the download dialog (HANDOFF 9.4). */
export function exportItrPack(request: ItrPackExportRequest): Promise<BlobDownload> {
  return apiFetch<BlobDownload>('/reports/itr-pack/export', {
    method: 'POST',
    body: { ...request, confirmed: true },
    responseType: 'blob',
    headers: languageHeaders(),
  });
}
