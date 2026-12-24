import { bookImportListResponse, bookImportRowsResponse, bookImportView } from '@books/shared';
import type {
  BookImportListResponse,
  BookImportMapping,
  BookImportRowsResponse,
  BookImportView,
  ConfirmBookImportBody,
  ImportPurpose,
  ImportRowKind,
  UndoBookImportBody,
} from '@books/shared';
import type { z } from 'zod';

import { apiFetch, apiFetchBlob } from './client.js';
import type { BlobDownload } from './client.js';

/** Moving whole books in and out (T-2101..T-2104): `/imports/books` and `/exports/books`. The company is the session's active company. */

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) throw new Error(`shared/api/imports.ts: ${what} did not match the shared schema: ${result.error.message}`);
  }
  return raw as z.infer<S>;
}

const one = (id: string): string => `/imports/books/${encodeURIComponent(id)}`;

/** `imports.create`: 202 with the import `queued`. All files of one import go together. */
export async function uploadBookImport({ files, purpose }: { files: readonly File[]; purpose: ImportPurpose }): Promise<BookImportView> {
  const form = new FormData();
  for (const file of files) form.append('file', file);
  return checked(bookImportView, await apiFetch<unknown>(`/imports/books?purpose=${purpose}`, { method: 'POST', body: form }), 'POST /imports/books');
}

export async function listBookImports(params: { purpose: ImportPurpose; page: number; pageSize: number }, signal?: AbortSignal): Promise<BookImportListResponse> {
  return checked(bookImportListResponse, await apiFetch<unknown>(`/imports/books?purpose=${params.purpose}&page=${params.page}&pageSize=${params.pageSize}`, { signal }), 'GET /imports/books');
}

export async function getBookImport(id: string, signal?: AbortSignal): Promise<BookImportView> {
  return checked(bookImportView, await apiFetch<unknown>(one(id), { signal }), 'GET /imports/books/:id');
}

export interface BookImportRowsParams {
  kind: ImportRowKind;
  show: 'all' | 'errors' | 'warnings';
  search?: string;
  page: number;
  pageSize: number;
}

export async function listBookImportRows(id: string, params: BookImportRowsParams, signal?: AbortSignal): Promise<BookImportRowsResponse> {
  const qs = new URLSearchParams({ kind: params.kind, show: params.show, page: String(params.page), pageSize: String(params.pageSize) });
  if (params.search) qs.set('search', params.search);
  return checked(bookImportRowsResponse, await apiFetch<unknown>(`${one(id)}/rows?${qs.toString()}`, { signal }), 'GET /imports/books/:id/rows');
}

/** `imports.edit`: saves the answers and reads the files again with them. */
export async function putBookImportMapping(id: string, body: { mapping: BookImportMapping; expectedVersion: number }): Promise<BookImportView> {
  return checked(bookImportView, await apiFetch<unknown>(`${one(id)}/mapping`, { method: 'PUT', body }), 'PUT /imports/books/:id/mapping');
}

/** `accounting.approve`: posts everything in one go in the background. */
export async function confirmBookImport(id: string, body: ConfirmBookImportBody): Promise<BookImportView> {
  return checked(bookImportView, await apiFetch<unknown>(`${one(id)}/confirm`, { method: 'POST', body }), 'POST /imports/books/:id/confirm');
}

/** `imports.edit`: only before the import is confirmed. */
export async function discardBookImport(id: string): Promise<BookImportView> {
  return checked(bookImportView, await apiFetch<unknown>(`${one(id)}/discard`, { method: 'POST' }), 'POST /imports/books/:id/discard');
}

/** `accounting.delete`: cancels what the import posted. */
export async function undoBookImport(id: string, body: UndoBookImportBody): Promise<BookImportView> {
  return checked(bookImportView, await apiFetch<unknown>(`${one(id)}/undo`, { method: 'POST', body }), 'POST /imports/books/:id/undo');
}

export interface BooksExportParams {
  format: 'tally_xml' | 'excel';
  from: string;
  to: string;
  masters: boolean;
}

/** `exports.export`: the file itself, named by the server. `companyId` = a client of the firm, instead of the open company (T-2623). */
export function downloadBooks(params: BooksExportParams, companyId?: string): Promise<BlobDownload> {
  return apiFetchBlob('/exports/books', { ...params, masters: String(params.masters) }, undefined, companyId);
}

export const bookImportKeys = {
  company: (companyKey: string) => ['bookImports', companyKey] as const,
  list: (companyKey: string, purpose: ImportPurpose, page: number, pageSize: number) => ['bookImports', companyKey, 'list', purpose, page, pageSize] as const,
  one: (companyKey: string, id: string) => ['bookImports', companyKey, 'one', id] as const,
  rows: (companyKey: string, id: string, version: number, params: BookImportRowsParams) =>
    ['bookImports', companyKey, 'rows', id, version, params.kind, params.show, params.search ?? '', params.page, params.pageSize] as const,
};
