import type { PurchaseAttachmentView } from '@books/shared';
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';

import * as repo from './purchase.attachments.repository.js';
import * as docRepo from './purchase.documents.repository.js';
import type { PurchaseCtx } from './purchase.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { sniffPdfOrImage } from '../../lib/file-signature.js';
import { FileTooLargeError, removeStorageKey, writeStreamToStorage } from '../../lib/file-storage.js';
import { recordOn } from '../audit/audit.service.js';

/**
 * T-1406: attachments of a purchase document (the supplier's bill image or PDF). Evidence, not
 * document content: no review engine, no `version` bump. All functions run in the caller's
 * transaction through `ctx.client`.
 */
export const PURCHASE_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const PURCHASE_ATTACHMENT_MAX_PER_DOCUMENT = 5;

export interface UploadFileInput {
  filename: string;
  stream: Readable;
  isTruncated: () => boolean;
}

export interface UploadOutcome {
  attachment: PurchaseAttachmentView;
  storageKey: string;
}

/** The client's name without path segments or control characters, at most 200 characters; falls back to `bill.<ext>`. */
export function safeFileName(raw: string, extension: string): string {
  // eslint-disable-next-line no-control-regex
  const base = (raw.split(/[\\/]/).pop() ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  const name = base === '' || base === '.' || base === '..' ? `bill.${extension}` : base;
  return name.length > 200 ? name.slice(0, 200) : name;
}

const tooLarge = () => new AppError('PURCHASE_ATTACHMENT_TOO_LARGE', { maxBytes: PURCHASE_ATTACHMENT_MAX_BYTES });

function isTooLarge(error: unknown): boolean {
  return error instanceof FileTooLargeError || (typeof error === 'object' && error !== null && (error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE');
}

async function requireDocument(ctx: PurchaseCtx, id: string, forUpdate: boolean): Promise<docRepo.HeaderRow> {
  const header = await docRepo.findHeader(ctx.client, ctx.companyId, id, forUpdate);
  if (!header) throw new AppError('PURCHASE_DOCUMENT_NOT_FOUND');
  return header;
}

async function view(ctx: PurchaseCtx, rows: Pick<repo.AttachmentFull, 'id' | 'fileName' | 'contentType' | 'sizeBytes' | 'uploadedBy' | 'createdAt'>[]): Promise<PurchaseAttachmentView[]> {
  const names = await docRepo.listUserNames(ctx.client, rows.map((r) => r.uploadedBy));
  return rows.map((a) => ({
    id: a.id,
    fileName: a.fileName,
    contentType: a.contentType,
    sizeBytes: a.sizeBytes,
    uploadedBy: { id: a.uploadedBy, name: names.get(a.uploadedBy) ?? '' },
    createdAt: a.createdAt,
  }));
}

async function auditAttachment(ctx: PurchaseCtx, action: string, a: repo.AttachmentFull): Promise<void> {
  await recordOn(
    ctx.client,
    {
      action,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'purchase_attachment',
      entityId: a.id,
      summary: { documentId: a.documentId, fileName: a.fileName, sizeBytes: a.sizeBytes, contentType: a.contentType, sha256: a.sha256 },
    },
    { userId: ctx.actor.userId, ...(ctx.actor.ip ? { ip: ctx.actor.ip } : {}), ...(ctx.actor.requestId ? { requestId: ctx.actor.requestId } : {}) },
  );
}

export async function list(ctx: PurchaseCtx, documentId: string): Promise<PurchaseAttachmentView[]> {
  await requireDocument(ctx, documentId, false);
  return view(ctx, await docRepo.listAttachments(ctx.client, ctx.companyId, [documentId]));
}

export async function upload(ctx: PurchaseCtx, documentId: string, file: UploadFileInput): Promise<UploadOutcome> {
  // The header lock serialises concurrent uploads, so the limit and duplicate checks are exact.
  const header = await requireDocument(ctx, documentId, true);
  if (header.status === 'discarded' || header.status === 'voided') throw new AppError('PURCHASE_ATTACHMENT_LOCKED');
  if ((await repo.countLive(ctx.client, ctx.companyId, documentId)) >= PURCHASE_ATTACHMENT_MAX_PER_DOCUMENT) {
    throw new AppError('PURCHASE_ATTACHMENT_LIMIT', { max: PURCHASE_ATTACHMENT_MAX_PER_DOCUMENT });
  }

  const attachmentId = randomUUID();
  const storageKey = `purchase/${ctx.companyId}/${documentId}/${attachmentId}`;
  let stored: Awaited<ReturnType<typeof writeStreamToStorage>>;
  try {
    stored = await writeStreamToStorage(storageKey, file.stream, { maxBytes: PURCHASE_ATTACHMENT_MAX_BYTES });
  } catch (error) {
    if (isTooLarge(error)) throw tooLarge();
    throw error;
  }

  try {
    if (file.isTruncated()) throw tooLarge();
    const sniffed = stored.sizeBytes === 0 ? null : sniffPdfOrImage(stored.head);
    if (!sniffed) throw new AppError('PURCHASE_ATTACHMENT_TYPE_INVALID', undefined, { fieldIssues: { file: [{ code: 'FILE_TYPE_UNSUPPORTED' }] } });
    if (await repo.findLiveBySha(ctx.client, ctx.companyId, documentId, stored.sha256)) throw new AppError('PURCHASE_ATTACHMENT_DUPLICATE');

    let row: repo.AttachmentFull;
    try {
      row = await repo.insert(ctx.client, ctx.companyId, {
        id: attachmentId,
        documentId,
        storageKey,
        fileName: safeFileName(file.filename, sniffed.extension),
        contentType: sniffed.contentType,
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
        uploadedBy: ctx.actor.userId,
      });
    } catch (error) {
      if (typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505') throw new AppError('PURCHASE_ATTACHMENT_DUPLICATE');
      throw error;
    }
    await auditAttachment(ctx, AUDIT_ACTIONS.PURCHASE_ATTACHMENT_ADDED, row);
    const [attachment] = await view(ctx, [row]);
    return { attachment: attachment!, storageKey };
  } catch (error) {
    await removeStorageKey(storageKey).catch(() => undefined);
    throw error;
  }
}

/** The upload succeeded but the request then failed (the transaction rolls back): remove the file, best effort. */
export async function abandonUpload(storageKey: string, log?: (message: string) => void): Promise<void> {
  await removeStorageKey(storageKey).catch((error: unknown) => log?.(`Could not remove orphaned purchase attachment ${storageKey}: ${String(error)}`));
}

/** For the content route: the live attachment (a removed one is not found). */
export async function getForContent(ctx: PurchaseCtx, documentId: string, id: string): Promise<repo.AttachmentFull> {
  await requireDocument(ctx, documentId, false);
  const row = await repo.findLive(ctx.client, ctx.companyId, documentId, id);
  if (!row) throw new AppError('PURCHASE_ATTACHMENT_NOT_FOUND');
  return row;
}

/**
 * D4: removable by the uploader or a `purchase.approve` holder, only while the document is a draft;
 * once posted or issued the evidence is permanent. Soft delete; the file stays on disk.
 */
export async function remove(ctx: PurchaseCtx, documentId: string, id: string): Promise<void> {
  const header = await requireDocument(ctx, documentId, true);
  const row = await repo.findLive(ctx.client, ctx.companyId, documentId, id, true);
  if (!row) throw new AppError('PURCHASE_ATTACHMENT_NOT_FOUND');
  if (header.status !== 'draft') throw new AppError('PURCHASE_ATTACHMENT_LOCKED');
  if (row.uploadedBy !== ctx.actor.userId && !ctx.permissions.has('purchase.approve')) {
    throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'purchase.approve' });
  }
  await repo.softDelete(ctx.client, ctx.companyId, id, ctx.actor.userId);
  await auditAttachment(ctx, AUDIT_ACTIONS.PURCHASE_ATTACHMENT_REMOVED, row);
}
