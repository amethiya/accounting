import {
  CLIENT_REQUEST_FILE_MAX_BYTES,
  CLIENT_REQUEST_FILE_REMOVE_WINDOW_HOURS,
  CLIENT_REQUEST_FILES_PER_MESSAGE,
  CLIENT_REQUEST_FILES_PER_REQUEST,
  clientRequestFilesFields,
  toFieldIssue,
} from '@books/shared';
import type { ClientRequestDetailView, FieldIssue, ClientRequestFilesFields, ClientRequestFileView, ClientRequestSide } from '@books/shared';
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';

import * as filesRepo from './client-requests.files.repository.js';
import * as repo from './client-requests.repository.js';
import { announce, detailOf, loadVisible, other, refOf, requireKey, sideOf, toFileViews } from './client-requests.service.js';
import type { ClientRequestCtx, ClientRequestRow } from './client-requests.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { sniffPdfOrImage, sniffSpreadsheetOrCsv } from '../../lib/file-signature.js';
import { FileTooLargeError, removeStorageKey, writeStreamToStorage } from '../../lib/file-storage.js';
import { recordOn } from '../audit/audit.service.js';

/**
 * T-1802 - files on a client request. A file belongs to a message: one multipart request creates one message with an
 * optional body and 1-5 files, with the same turn handover as a reply (T-1801 D2). Bytes live under
 * `client-requests/<companyId>/<requestId>/<fileId>` (no user-supplied name in the key). Removing a file is a soft
 * delete by its uploader within 24 hours; the bytes are KEPT (Q-CP-02 A, recorded in docs/big-decisions.md).
 */
export const CLIENT_REQUEST_FILE_ROUTE_MAX_FILES = CLIENT_REQUEST_FILES_PER_MESSAGE;

export interface UploadFileInput {
  filename: string;
  mimetype: string;
  stream: Readable;
  isTruncated: () => boolean;
}

/** A file already written to storage, waiting for the message that will own it. */
export interface StoredUpload {
  id: string;
  storageKey: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
}

const tooLarge = () => new AppError('CLIENT_REQUEST_FILE_TOO_LARGE', { maxBytes: CLIENT_REQUEST_FILE_MAX_BYTES });

function isTooLarge(error: unknown): boolean {
  return error instanceof FileTooLargeError || (typeof error === 'object' && error !== null && (error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE');
}

/** The client's name without path segments or control characters, at most 200 characters; falls back to `file.<ext>`. */
export function safeFileName(raw: string, extension: string): string {
  // eslint-disable-next-line no-control-regex
  const base = (raw.split(/[\\/]/).pop() ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  const name = base === '' || base === '.' || base === '..' ? `file.${extension}` : base;
  return name.length > 200 ? name.slice(0, 200) : name;
}

const GENERIC_TYPES = new Set(['', 'application/octet-stream']);
const DECLARED_OK: Record<string, string[]> = {
  'application/pdf': ['application/pdf', 'application/x-pdf'],
  'image/jpeg': ['image/jpeg', 'image/jpg', 'image/pjpeg'],
  'image/png': ['image/png'],
  'image/webp': ['image/webp'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  'application/vnd.ms-excel': ['application/vnd.ms-excel'],
  'text/csv': ['text/csv', 'application/csv', 'text/plain', 'text/comma-separated-values', 'application/vnd.ms-excel'],
};
const EXTENSIONS: Record<string, string[]> = { pdf: ['pdf'], jpg: ['jpg', 'jpeg'], png: ['png'], webp: ['webp'], xlsx: ['xlsx'], xls: ['xls'], csv: ['csv'] };

/** D2: the sniffed type decides; the declared content type and the extension must agree with it. */
function sniff(head: Buffer, fileName: string, declared: string): { contentType: string; extension: string } | null {
  const found = sniffPdfOrImage(head) ?? sniffSpreadsheetOrCsv(head, fileName);
  if (!found) return null;
  const dot = fileName.lastIndexOf('.');
  const ext = dot >= 0 ? fileName.slice(dot + 1).toLowerCase() : '';
  if (ext !== '' && !EXTENSIONS[found.extension]!.includes(ext)) return null;
  const type = (declared.split(';')[0] ?? '').trim().toLowerCase();
  if (!GENERIC_TYPES.has(type) && !DECLARED_OK[found.contentType]!.includes(type)) return null;
  return found;
}

async function auditFile(ctx: ClientRequestCtx, action: string, request: ClientRequestRow, f: { id: string; fileName: string; sizeBytes: number; contentType: string }): Promise<void> {
  // Never file content (D9).
  await recordOn(
    ctx.client,
    {
      action,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'client_request_file',
      entityId: f.id,
      summary: { ref: refOf(request), fileName: f.fileName, sizeBytes: f.sizeBytes, contentType: f.contentType },
    },
    { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId },
  );
}

export interface UploadStart {
  fields: ClientRequestFilesFields;
  side: ClientRequestSide;
}

/**
 * Checked before the first byte is written: the caller may reply, the request is open, the text fields are valid,
 * and the 25-file limit still has room. Everything is checked again under the row lock in `commitUpload`.
 */
export async function beginUpload(ctx: ClientRequestCtx, requestId: string, rawFields: Record<string, string>): Promise<UploadStart> {
  const side = sideOf(ctx);
  requireKey(ctx, 'tasks.view');
  requireKey(ctx, 'tasks.edit');
  const row = await loadVisible(ctx, requestId);
  const parsed = clientRequestFilesFields.safeParse(rawFields);
  if (!parsed.success) {
    const fieldIssues: Record<string, FieldIssue[]> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'body');
      (fieldIssues[key] ??= []).push(toFieldIssue(issue));
    }
    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues });
  }
  if (parsed.data.visibility === 'internal' && side !== 'practice') throw new AppError('CLIENT_REQUEST_SIDE_INVALID');
  if (row.status !== 'open') throw new AppError('CLIENT_REQUEST_STATE_INVALID', { status: row.status });
  if ((await filesRepo.countLive(ctx.client, ctx.companyId, requestId)) >= CLIENT_REQUEST_FILES_PER_REQUEST) {
    throw new AppError('CLIENT_REQUEST_FILE_LIMIT', { max: CLIENT_REQUEST_FILES_PER_REQUEST });
  }
  return { fields: parsed.data, side };
}

/** Streams one file to storage and checks it. On any failure its bytes (and `.part`) are gone. */
export async function storeFile(ctx: ClientRequestCtx, requestId: string, file: UploadFileInput): Promise<StoredUpload> {
  const id = randomUUID();
  const storageKey = `client-requests/${ctx.companyId}/${requestId}/${id}`;
  let stored: Awaited<ReturnType<typeof writeStreamToStorage>>;
  try {
    stored = await writeStreamToStorage(storageKey, file.stream, { maxBytes: CLIENT_REQUEST_FILE_MAX_BYTES });
  } catch (error) {
    if (isTooLarge(error)) throw tooLarge();
    throw error;
  }
  try {
    if (file.isTruncated()) throw tooLarge();
    if (stored.sizeBytes === 0) throw new AppError('CLIENT_REQUEST_FILE_EMPTY');
    const fileName = safeFileName(file.filename, 'bin');
    const sniffed = sniff(stored.head, fileName, file.mimetype);
    if (!sniffed) throw new AppError('CLIENT_REQUEST_FILE_TYPE_UNSUPPORTED', { fileName });
    return { id, storageKey, fileName: safeFileName(file.filename, sniffed.extension), contentType: sniffed.contentType, sizeBytes: stored.sizeBytes, sha256: stored.sha256 };
  } catch (error) {
    await removeStorageKey(storageKey).catch(() => undefined);
    throw error;
  }
}

/** The request failed after files were stored (the transaction rolls back): remove them, best effort. */
export async function abandonUploads(keys: string[], log?: (message: string) => void): Promise<void> {
  for (const key of keys) {
    await removeStorageKey(key).catch((error: unknown) => log?.(`Could not remove orphaned client request file ${key}: ${String(error)}`));
  }
}

/** Creates the message (with `has_files` set in the INSERT) and the file rows, hands the turn over, audits each file. */
export async function commitUpload(ctx: ClientRequestCtx, requestId: string, start: UploadStart, uploads: StoredUpload[]): Promise<ClientRequestDetailView> {
  const { fields, side } = start;
  if (uploads.length < 1 || uploads.length > CLIENT_REQUEST_FILES_PER_MESSAGE) throw new AppError('CLIENT_REQUEST_MULTIPART_INVALID');
  requireKey(ctx, 'tasks.edit');
  const row = await loadVisible(ctx, requestId, true);
  if (row.status !== 'open') throw new AppError('CLIENT_REQUEST_STATE_INVALID', { status: row.status });

  if ((await filesRepo.countLive(ctx.client, ctx.companyId, requestId)) + uploads.length > CLIENT_REQUEST_FILES_PER_REQUEST) {
    throw new AppError('CLIENT_REQUEST_FILE_LIMIT', { max: CLIENT_REQUEST_FILES_PER_REQUEST });
  }
  const seen = new Map<string, StoredUpload>();
  for (const u of uploads) {
    const first = seen.get(u.sha256);
    if (first) throw new AppError('CLIENT_REQUEST_FILE_DUPLICATE', { fileName: first.fileName, uploadedAt: new Date().toISOString() });
    seen.set(u.sha256, u);
    const dup = await filesRepo.findLiveBySha(ctx.client, ctx.companyId, requestId, u.sha256);
    if (dup) throw new AppError('CLIENT_REQUEST_FILE_DUPLICATE', { fileName: dup.fileName, uploadedAt: dup.createdAt });
  }

  const message = await repo.insertMessage(ctx.client, {
    companyId: ctx.companyId,
    requestId,
    kind: 'message',
    event: null,
    visibility: fields.visibility,
    body: fields.body ?? null,
    authorId: ctx.actor.userId,
    authorSide: side,
    viaType: ctx.via.scopeType,
    viaId: ctx.via.scopeId,
    hasFiles: true,
  });
  for (const u of uploads) {
    try {
      await filesRepo.insert(ctx.client, {
        id: u.id,
        companyId: ctx.companyId,
        requestId,
        messageId: message.id,
        storageKey: u.storageKey,
        fileName: u.fileName,
        contentType: u.contentType,
        sizeBytes: u.sizeBytes,
        sha256: u.sha256,
        uploadedBy: ctx.actor.userId,
      });
    } catch (error) {
      // The partial unique index is the backstop for two uploads that raced past the row lock.
      if (typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505' && (error as { constraint?: string }).constraint === 'client_request_files_dup_idx') {
        const dup = await filesRepo.findLiveBySha(ctx.client, ctx.companyId, requestId, u.sha256);
        throw new AppError('CLIENT_REQUEST_FILE_DUPLICATE', { fileName: dup?.fileName ?? u.fileName, uploadedAt: dup?.createdAt ?? new Date().toISOString() });
      }
      throw error;
    }
  }

  if (fields.visibility === 'internal') {
    // Never moves the turn, never changes what the client sees (so no version bump).
    await repo.patch(ctx.client, ctx.companyId, requestId, { internalActivity: true, bumpVersion: false });
  } else {
    await repo.patch(ctx.client, ctx.companyId, requestId, {
      sharedActivity: { side, countsAsMessage: true },
      waitingOn: other(side),
      fileCountDelta: uploads.length,
      bumpVersion: true,
    });
  }
  const fresh = (await repo.findById(ctx.client, ctx.companyId, requestId))!;
  for (const u of uploads) await auditFile(ctx, AUDIT_ACTIONS.CLIENT_REQUEST_FILE_ADDED, fresh, u);
  if (fields.visibility === 'shared') announce(ctx, 'replied', requestId, side);
  return detailOf(ctx, side, fresh);
}

export async function list(ctx: ClientRequestCtx, requestId: string): Promise<ClientRequestFileView[]> {
  const side = sideOf(ctx);
  requireKey(ctx, 'tasks.view');
  await loadVisible(ctx, requestId);
  return toFileViews(ctx, await filesRepo.listForRequest(ctx.client, ctx.companyId, requestId, side === 'practice'));
}

/** Not-found for a missing, removed, or other-side-internal file: its bytes are never served. */
async function findVisibleFile(ctx: ClientRequestCtx, side: ClientRequestSide, requestId: string, fileId: string, forUpdate = false): Promise<filesRepo.FileRow> {
  const file = await filesRepo.findById(ctx.client, ctx.companyId, requestId, fileId, forUpdate);
  if (!file || file.deletedAt !== null || (file.visibility === 'internal' && side !== 'practice')) throw new AppError('CLIENT_REQUEST_FILE_NOT_FOUND');
  return file;
}

export async function getForContent(ctx: ClientRequestCtx, requestId: string, fileId: string): Promise<filesRepo.FileRow> {
  const side = sideOf(ctx);
  requireKey(ctx, 'tasks.view');
  await loadVisible(ctx, requestId);
  return findVisibleFile(ctx, side, requestId, fileId);
}

/** D7: the uploader only, while the request is open, within 24 hours of upload. Soft delete; the bytes stay (Q-CP-02 A). */
export async function remove(ctx: ClientRequestCtx, requestId: string, fileId: string): Promise<void> {
  const side = sideOf(ctx);
  requireKey(ctx, 'tasks.view');
  requireKey(ctx, 'tasks.edit');
  const row = await loadVisible(ctx, requestId, true);
  const file = await findVisibleFile(ctx, side, requestId, fileId, true);
  if (file.uploadedBy !== ctx.actor.userId) throw new AppError('CLIENT_REQUEST_FILE_NOT_OWNER');
  if (row.status !== 'open') throw new AppError('CLIENT_REQUEST_STATE_INVALID', { status: row.status });
  if ((await filesRepo.ageHours(ctx.client, ctx.companyId, fileId)) > CLIENT_REQUEST_FILE_REMOVE_WINDOW_HOURS) throw new AppError('CLIENT_REQUEST_FILE_LOCKED');

  await filesRepo.softDelete(ctx.client, ctx.companyId, fileId, ctx.actor.userId);
  // Only shared files are in the request's file_count; a client-visible change bumps the version, an internal one does not.
  await repo.patch(ctx.client, ctx.companyId, requestId, file.visibility === 'shared' ? { fileCountDelta: -1, bumpVersion: true } : { bumpVersion: false });
  await auditFile(ctx, AUDIT_ACTIONS.CLIENT_REQUEST_FILE_REMOVED, row, file);
}
