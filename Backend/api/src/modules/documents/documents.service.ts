import {
  FILE_FOLDERS,
  FILE_MAX_BYTES,
  FILE_NAME_MAX,
  FILE_PROFIT_FOLDERS,
  FILE_PROFIT_FOLDER_KEYS,
  FILE_STORE_FOLDERS,
  FILES_PER_UPLOAD,
  fileUploadFields,
  toFieldIssue,
} from '@books/shared';
import type {
  FieldIssue,
  FileFolder,
  FileFoldersView,
  FileListQuery,
  FileListResponse,
  FileSource,
  FileStoreFolder,
  FileUploadFields,
  FileUploadResponse,
  FileView,
  UpdateFileBody,
} from '@books/shared';
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';

import * as repo from './documents.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import { sniffAttachment } from '../../lib/file-signature.js';
import { FileTooLargeError, removeStorageKey, writeStreamToStorage } from '../../lib/file-storage.js';
import { recordOn } from '../audit/audit.service.js';
import { safeFileName } from '../client-requests/client-requests.files.service.js';
import { visibleLinkTypes } from '../client-requests/client-requests.service.js';
import type { ClientRequestCtx } from '../client-requests/client-requests.types.js';
import { shapeActors } from '../review/review.read.service.js';

/**
 * T-2601 - the company file store: papers kept for the business itself, plus a read-only view of every file that
 * already belongs to a bill, expense, bank statement, GST download or client request. A file never gets easier to
 * reach by being listed here: each automatic folder needs the view key of the module it comes from, request files
 * keep their request's rules, and folders that show profit figures need the profit-figure keys. Nothing here touches
 * the books. Removed papers are hidden and their bytes kept (as Q-CP-02 A).
 */
export type DocumentsCtx = ClientRequestCtx;

const has = (ctx: DocumentsCtx, key: string): boolean => ctx.permissions.has(key as PermissionKey);
const requireKey = (ctx: DocumentsCtx, key: PermissionKey): void => {
  if (!has(ctx, key)) throw new AppError('RBAC_PERMISSION_MISSING', { permission: key });
};

const isStoreFolder = (folder: FileFolder): folder is FileStoreFolder => (FILE_STORE_FOLDERS as readonly string[]).includes(folder);

const AUTO_FOLDER_KEY: Record<Exclude<FileFolder, FileStoreFolder>, PermissionKey> = {
  purchase_papers: 'purchase.view',
  expense_receipts: 'expenses.view',
  bank_statements: 'statement.view',
  gst_2b: 'gst.view',
  request_files: 'tasks.view',
  customer_uploads: 'portal.view',
};

/** Originals that no other screen lets a person download: taking them out needs the module's export key. */
const OPEN_KEY: Partial<Record<FileSource, PermissionKey>> = { statement: 'statement.export', gst: 'gst.export' };

function canSeeFolder(ctx: DocumentsCtx, folder: FileFolder): boolean {
  if (!isStoreFolder(folder)) return has(ctx, AUTO_FOLDER_KEY[folder]);
  return has(ctx, 'accounting.view') && (!FILE_PROFIT_FOLDERS.includes(folder) || FILE_PROFIT_FOLDER_KEYS.every((k) => has(ctx, k)));
}

const visibilityOf = (ctx: DocumentsCtx): repo.Visibility => ({
  folders: FILE_FOLDERS.filter((f) => canSeeFolder(ctx, f)),
  internal: ctx.via.scopeType === 'ca_firm',
  linkTypes: visibleLinkTypes(ctx),
});

const canOpen = (ctx: DocumentsCtx, source: FileSource): boolean => {
  const key = OPEN_KEY[source];
  return key === undefined || has(ctx, key);
};
const canRemove = (ctx: DocumentsCtx, row: repo.FileRow): boolean =>
  row.source === 'store' && has(ctx, 'accounting.edit') && (row.uploadedBy === ctx.actor.userId || has(ctx, 'accounting.delete'));

async function viewsOf(ctx: DocumentsCtx, rows: repo.FileRow[]): Promise<FileView[]> {
  // Purchase, expense, statement and GST files record only the person, as their own screens show.
  const refOf = (r: repo.FileRow) => ({ userId: r.uploadedBy, viaType: r.viaType ?? 'company', viaId: r.viaId });
  const actor = await shapeActors(ctx, rows.map(refOf));
  return rows.map((r) => ({
    source: r.source,
    id: r.id,
    folder: r.folder,
    fileName: r.fileName,
    contentType: r.contentType,
    sizeBytes: r.sizeBytes,
    note: r.note,
    uploadedBy: actor(refOf(r)),
    createdAt: r.createdAt,
    parent: r.parentType !== null && r.parentId !== null ? { type: r.parentType, id: r.parentId, label: r.parentLabel } : null,
    internal: r.internal,
    canOpen: canOpen(ctx, r.source),
    canEdit: r.source === 'store' && has(ctx, 'accounting.edit'),
    canRemove: canRemove(ctx, r),
  }));
}

// --------------------------------------------------------------------- reads

export async function list(ctx: DocumentsCtx, query: FileListQuery): Promise<FileListResponse> {
  const { rows, total } = await repo.list(ctx.client, ctx.companyId, visibilityOf(ctx), query);
  return { data: await viewsOf(ctx, rows), page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) };
}

export async function folders(ctx: DocumentsCtx): Promise<FileFoldersView> {
  const visibility = visibilityOf(ctx);
  const counts = await repo.countByFolder(ctx.client, ctx.companyId, visibility);
  const out = visibility.folders.map((folder) => ({ folder, count: counts.get(folder) ?? 0, canAdd: isStoreFolder(folder) && has(ctx, 'accounting.create') }));
  return { folders: out, total: out.reduce((sum, f) => sum + f.count, 0) };
}

/** Not-found for a missing, removed or hidden file (the same answer, so it does not reveal what exists). */
async function findOne(ctx: DocumentsCtx, source: FileSource, id: string): Promise<repo.FileRow> {
  const [row] = await repo.findVisible(ctx.client, ctx.companyId, visibilityOf(ctx), source, [id]);
  if (!row) throw new AppError('DOCUMENT_FILE_NOT_FOUND');
  return row;
}

export async function getForContent(ctx: DocumentsCtx, source: FileSource, id: string): Promise<repo.FileRow> {
  const row = await findOne(ctx, source, id);
  if (!canOpen(ctx, source)) throw new AppError('DOCUMENT_FILE_OPEN_NOT_ALLOWED');
  return row;
}

// -------------------------------------------------------------------- upload

export interface UploadFileInput {
  filename: string;
  mimetype: string;
  stream: Readable;
  isTruncated: () => boolean;
}

export interface StoredUpload {
  id: string;
  storageKey: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
}

function requireFolder(ctx: DocumentsCtx, folder: FileStoreFolder): void {
  if (!canSeeFolder(ctx, folder)) throw new AppError('DOCUMENT_FILE_FOLDER_NOT_ALLOWED');
}

/** Checked before the first byte is written. */
export function beginUpload(ctx: DocumentsCtx, rawFields: Record<string, string>): FileUploadFields {
  requireKey(ctx, 'accounting.create');
  const parsed = fileUploadFields.safeParse(rawFields);
  if (!parsed.success) {
    const fieldIssues: Record<string, FieldIssue[]> = {};
    for (const issue of parsed.error.issues) (fieldIssues[String(issue.path[0] ?? 'folder')] ??= []).push(toFieldIssue(issue));
    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues });
  }
  requireFolder(ctx, parsed.data.folder);
  return parsed.data;
}

/** Streams one file to storage and checks it. On any failure its bytes (and `.part`) are gone. */
export async function storeFile(ctx: Pick<DocumentsCtx, 'companyId'>, file: UploadFileInput): Promise<StoredUpload> {
  const id = randomUUID();
  const storageKey = `documents/${ctx.companyId}/${id}`;
  const tooLarge = () => new AppError('DOCUMENT_FILE_TOO_LARGE', { maxBytes: FILE_MAX_BYTES });
  const stored = await writeStreamToStorage(storageKey, file.stream, { maxBytes: FILE_MAX_BYTES }).catch((error: unknown) => {
    throw error instanceof FileTooLargeError || (error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE' ? tooLarge() : error;
  });
  try {
    if (file.isTruncated()) throw tooLarge();
    const fileName = safeFileName(file.filename, 'bin');
    if (stored.sizeBytes === 0) throw new AppError('DOCUMENT_FILE_EMPTY', { fileName });
    const sniffed = sniffAttachment(stored.head, fileName, file.mimetype);
    if (!sniffed) throw new AppError('DOCUMENT_FILE_TYPE_UNSUPPORTED', { fileName });
    return { id, storageKey, fileName: safeFileName(file.filename, sniffed.extension), contentType: sniffed.contentType, sizeBytes: stored.sizeBytes, sha256: stored.sha256 };
  } catch (error) {
    await removeStorageKey(storageKey).catch(() => undefined);
    throw error;
  }
}

/** The request failed after files were stored (the transaction rolls back): remove them, best effort. */
export async function abandonUploads(keys: string[], log?: (message: string) => void): Promise<void> {
  for (const key of keys) {
    await removeStorageKey(key).catch((error: unknown) => log?.(`Could not remove orphaned document file ${key}: ${String(error)}`));
  }
}

async function audit(ctx: DocumentsCtx, action: string, id: string, summary: Record<string, unknown>): Promise<void> {
  // Never file content.
  await recordOn(
    ctx.client,
    { action, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: 'document_file', entityId: id, summary },
    { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId },
  );
}

/** All files or none: a duplicate rolls the whole upload back. */
export async function commitUpload(ctx: DocumentsCtx, fields: FileUploadFields, uploads: StoredUpload[]): Promise<FileUploadResponse> {
  if (uploads.length < 1 || uploads.length > FILES_PER_UPLOAD) throw new AppError('DOCUMENT_FILE_MULTIPART_INVALID');
  for (const u of uploads) {
    const added = await repo.insert(ctx.client, {
      ...u,
      companyId: ctx.companyId,
      folder: fields.folder,
      note: fields.note || null,
      uploadedBy: ctx.actor.userId,
      viaType: ctx.via.scopeType,
      viaId: ctx.via.scopeId,
    });
    // The caller's own file name, not the stored one: the existing copy may be in a folder they cannot see.
    if (!added) throw new AppError('DOCUMENT_FILE_DUPLICATE', { fileName: u.fileName });
    await audit(ctx, AUDIT_ACTIONS.DOCUMENT_FILE_ADDED, u.id, { folder: fields.folder, fileName: u.fileName, sizeBytes: u.sizeBytes, contentType: u.contentType });
  }
  const rows = await repo.findVisible(ctx.client, ctx.companyId, visibilityOf(ctx), 'store', uploads.map((u) => u.id));
  return { files: await viewsOf(ctx, rows) };
}

// ------------------------------------------------------------------- changes

/** A new name keeps the old extension, so the file still opens in the right program. */
function renamed(next: string, current: string): string {
  const dot = current.lastIndexOf('.');
  const ext = dot > 0 ? current.slice(dot) : '';
  const base = safeFileName(next, ext.slice(1) || 'bin');
  return base.toLowerCase().endsWith(ext.toLowerCase()) ? base : `${base.slice(0, FILE_NAME_MAX - ext.length)}${ext}`;
}

export async function update(ctx: DocumentsCtx, id: string, body: UpdateFileBody): Promise<FileView> {
  requireKey(ctx, 'accounting.edit');
  await repo.lock(ctx.client, ctx.companyId, id);
  const row = await findOne(ctx, 'store', id);
  if (body.folder) requireFolder(ctx, body.folder);
  const before = { fileName: row.fileName, folder: row.folder as FileStoreFolder, note: row.note };
  const after = {
    fileName: body.fileName === undefined ? before.fileName : renamed(body.fileName, before.fileName),
    folder: body.folder ?? before.folder,
    note: body.note === undefined ? before.note : body.note || null,
  };
  await repo.update(ctx.client, ctx.companyId, id, after);
  await audit(ctx, AUDIT_ACTIONS.DOCUMENT_FILE_UPDATED, id, { before, after });
  return (await viewsOf(ctx, [await findOne(ctx, 'store', id)]))[0]!;
}

export async function remove(ctx: DocumentsCtx, id: string): Promise<void> {
  requireKey(ctx, 'accounting.edit');
  await repo.lock(ctx.client, ctx.companyId, id);
  const row = await findOne(ctx, 'store', id);
  if (!canRemove(ctx, row)) throw new AppError('DOCUMENT_FILE_REMOVE_NOT_ALLOWED');
  await repo.softDelete(ctx.client, ctx.companyId, id, ctx.actor.userId);
  await audit(ctx, AUDIT_ACTIONS.DOCUMENT_FILE_REMOVED, id, { folder: row.folder, fileName: row.fileName, sizeBytes: row.sizeBytes, contentType: row.contentType });
}
