import { fileFoldersView, fileListResponse, fileUploadResponse, fileView } from '@books/shared';
import type { FileFolder, FileFoldersView, FileListQuery, FileListResponse, FileSource, FileStoreFolder, FileUploadResponse, FileView, UpdateFileBody } from '@books/shared';
import type { z } from 'zod';

import { apiFetch, apiFetchBlob } from './client.js';
import type { BlobDownload } from './client.js';

/** Typed calls for the company file store (T-2601). Checked against the shared schemas in dev builds only (the `review.ts` convention). */
const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) throw new Error(`shared/api/files.ts: ${what} did not match the shared schema: ${result.error.message}`);
  }
  return raw as z.infer<S>;
}

export interface FileListParams {
  folder?: FileFolder;
  search?: string;
  sort?: FileListQuery['sort'];
  page: number;
  pageSize: number;
}

export async function listFiles(params: FileListParams, signal?: AbortSignal): Promise<FileListResponse> {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined) qs.set(key, String(value));
  return checked(fileListResponse, await apiFetch<unknown>(`/files?${qs.toString()}`, { signal }), 'GET /files');
}

export async function getFileFolders(signal?: AbortSignal): Promise<FileFoldersView> {
  return checked(fileFoldersView, await apiFetch<unknown>('/files/folders', { signal }), 'GET /files/folders');
}

/** The text fields go first (the server reads them before the files). */
export async function uploadFiles(input: { folder: FileStoreFolder; note: string; files: readonly File[] }): Promise<FileUploadResponse> {
  const form = new FormData();
  form.append('folder', input.folder);
  if (input.note.trim() !== '') form.append('note', input.note.trim());
  for (const file of input.files) form.append('file', file, file.name);
  return checked(fileUploadResponse, await apiFetch<unknown>('/files', { method: 'POST', body: form }), 'POST /files');
}

export async function updateFile(id: string, body: UpdateFileBody): Promise<FileView> {
  return checked(fileView, await apiFetch<unknown>(`/files/${encodeURIComponent(id)}`, { method: 'PUT', body }), 'PUT /files/:id');
}

export async function removeFile(id: string): Promise<void> {
  await apiFetch<unknown>(`/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** The bytes, through the auth headers a plain link cannot send. */
export function fetchFileContent(source: FileSource, id: string, options: { inline?: boolean } = {}): Promise<BlobDownload> {
  return apiFetchBlob(`/files/${source}/${encodeURIComponent(id)}/content`, options.inline ? { inline: '1' } : {});
}

export const fileKeys = {
  company: (companyKey: string) => ['files', companyKey] as const,
  list: (companyKey: string, params: FileListParams) => ['files', companyKey, 'list', params] as const,
  folders: (companyKey: string) => ['files', companyKey, 'folders'] as const,
};
