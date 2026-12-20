import {
  GST_2B_JSON_MAX_BYTES,
  GST_2B_XLSX_MAX_BYTES,
  gst2bSummary,
  type Gst2bRowListQuery,
  type Gst2bRowListResponse,
  type Gst2bUploadListQuery,
  type Gst2bUploadListResponse,
  type Gst2bUploadView,
} from '@books/shared';
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';

import { gst2bDuplicateFile, gst2bFileTooLarge, gst2bFileType, gst2bUploadNotFound, gst2bUploadStateInvalid } from './gst.errors.js';
import * as repo from './gst.gstr2b.uploads.repository.js';
import { assertGstRegistered } from './gst.settings.service.js';
import type { GstCtx } from './gst.types.js';
import { afterCommit } from '../../common/after-commit.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { enqueueGst2bImport } from '../../jobs/queues.js';
import { looksLikeJson, sniffSpreadsheetOrCsv } from '../../lib/file-signature.js';
import { FileTooLargeError, removeStorageKey, writeStreamToStorage } from '../../lib/file-storage.js';
import { recordOn } from '../audit/audit.service.js';

/**
 * T-1905: GSTR-2B uploads (store, list, view rows, discard, retry). Runs in the caller's transaction. The parser is
 * never called from here: the upload only queues a job after commit (HANDOFF 6.4, 9.15). Audit summaries carry file
 * facts and counts, never row contents (D7).
 */

const ENTITY = 'gst_2b_upload';

async function audit(ctx: GstCtx, action: string, uploadId: string, summary: Record<string, unknown>): Promise<void> {
  await recordOn(
    ctx.client,
    { action, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: ENTITY, entityId: uploadId, summary },
    ctx.actor,
  );
}

/** The client's name without path segments or control characters, at most 255 characters. */
export function safeFileName(raw: string, extension: string): string {
  // eslint-disable-next-line no-control-regex
  const base = (raw.split(/[\\/]/).pop() ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  const name = base === '' || base === '.' || base === '..' ? `gstr2b.${extension}` : base;
  return name.length > 255 ? name.slice(0, 255) : name;
}

export function toView(r: repo.UploadRow): Gst2bUploadView {
  const summary = gst2bSummary.safeParse(r.summary);
  return {
    id: r.id,
    period: r.period,
    sourceFormat: r.sourceFormat,
    fileName: r.fileName,
    sizeBytes: r.sizeBytes,
    status: r.status,
    errorCode: r.errorCode,
    isActive: r.isActive,
    supersededBy: r.supersededBy,
    rowCount: r.rowCount,
    supplierCount: r.supplierCount,
    summary: summary.success ? summary.data : null,
    uploadedBy: { id: r.uploadedBy, name: r.uploadedByName },
    uploadedAt: r.uploadedAt,
    processedAt: r.processedAt,
    discardedAt: r.discardedAt,
  };
}

async function requireUpload(ctx: GstCtx, id: string, forUpdate = false): Promise<repo.UploadRow> {
  const row = await repo.findUpload(ctx.client, ctx.companyId, id, forUpdate);
  if (!row) throw gst2bUploadNotFound();
  return row;
}

function enqueueAfterCommit(ctx: GstCtx, uploadId: string, round: number | string): void {
  const data = { companyId: ctx.companyId, uploadId };
  // A failed enqueue leaves the row `queued` for the start-up sweep; the response is still 202.
  afterCommit(ctx.client, async () => {
    await enqueueGst2bImport(data, round).catch((error: unknown) => {
      console.error(`gst-2b upload ${uploadId}: could not enqueue (the start-up sweep will): ${error instanceof Error ? error.name : 'error'}`);
    });
  });
}

// ------------------------------------------------------------------ upload

export interface UploadFileInput {
  filename: string;
  stream: Readable;
  isTruncated: () => boolean;
}

export interface UploadOutcome {
  upload: Gst2bUploadView;
  storageKey: string;
}

const isTooLarge = (error: unknown): boolean =>
  error instanceof FileTooLargeError || (typeof error === 'object' && error !== null && (error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE');

/** D1/D2: store, sniff, fingerprint, insert `queued`, queue the job after commit. */
export async function upload(ctx: GstCtx, file: UploadFileInput): Promise<UploadOutcome> {
  await assertGstRegistered(ctx);
  const dot = file.filename.lastIndexOf('.');
  const ext = dot >= 0 ? file.filename.slice(dot + 1).toLowerCase() : '';
  if (ext !== 'json' && ext !== 'xlsx') throw gst2bFileType();
  const maxBytes = ext === 'json' ? GST_2B_JSON_MAX_BYTES : GST_2B_XLSX_MAX_BYTES;

  const uploadId = randomUUID();
  const storageKey = `gst-2b/${ctx.companyId}/${uploadId}.${ext}`;
  let stored: Awaited<ReturnType<typeof writeStreamToStorage>>;
  try {
    stored = await writeStreamToStorage(storageKey, file.stream, { maxBytes });
  } catch (error) {
    if (isTooLarge(error)) throw gst2bFileTooLarge(maxBytes);
    throw error;
  }

  try {
    if (file.isTruncated()) throw gst2bFileTooLarge(maxBytes);
    const typeOk =
      stored.sizeBytes > 0 && (ext === 'json' ? looksLikeJson(stored.head) : sniffSpreadsheetOrCsv(stored.head, `x.${ext}`)?.extension === 'xlsx');
    if (!typeOk) throw gst2bFileType();

    // Only an ACTIVE upload blocks a re-upload: a failed or superseded file may be uploaded again.
    await repo.lockSha(ctx.client, ctx.companyId, stored.sha256);
    const active = await repo.findActiveBySha(ctx.client, ctx.companyId, stored.sha256);
    if (active) throw gst2bDuplicateFile(active);

    const fileName = safeFileName(file.filename, ext);
    await repo.insertUpload(ctx.client, ctx.companyId, {
      id: uploadId,
      sourceFormat: ext,
      storageKey,
      fileName,
      sizeBytes: stored.sizeBytes,
      sha256: stored.sha256,
      uploadedBy: ctx.actor.userId,
    });
    await audit(ctx, AUDIT_ACTIONS.GST_2B_UPLOADED, uploadId, { fileName, sizeBytes: stored.sizeBytes, sha256: stored.sha256, format: ext });
    enqueueAfterCommit(ctx, uploadId, 0);
    return { upload: toView(await requireUpload(ctx, uploadId)), storageKey };
  } catch (error) {
    await removeStorageKey(storageKey).catch(() => undefined);
    throw error;
  }
}

/** The upload succeeded but the request then failed (the transaction rolls back): remove the file, best effort. */
export async function abandonUpload(storageKey: string, log?: (message: string) => void): Promise<void> {
  await removeStorageKey(storageKey).catch((error: unknown) => log?.(`Could not remove orphaned GSTR-2B file ${storageKey}: ${String(error)}`));
}

// ------------------------------------------------------------------- reads

export async function list(ctx: GstCtx, query: Gst2bUploadListQuery): Promise<Gst2bUploadListResponse> {
  const { rows, total } = await repo.listUploads(ctx.client, ctx.companyId, {
    period: query.period,
    status: query.status,
    includeDiscarded: query.includeDiscarded ?? false,
    page: query.page,
    pageSize: query.pageSize,
  });
  return { data: rows.map(toView), page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) };
}

export async function get(ctx: GstCtx, id: string): Promise<Gst2bUploadView> {
  return toView(await requireUpload(ctx, id));
}

export async function listRows(ctx: GstCtx, id: string, query: Gst2bRowListQuery): Promise<Gst2bRowListResponse> {
  const upload = await requireUpload(ctx, id);
  if (upload.status !== 'ready') throw gst2bUploadStateInvalid(upload.status);
  const { rows, total } = await repo.listRows(ctx.client, ctx.companyId, id, query);
  return { data: rows, page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) };
}

// ------------------------------------------------------------------ writes

/** D6: discard; if it was the active upload the most recent earlier ready one of the month becomes active again. */
export async function discard(ctx: GstCtx, id: string): Promise<Gst2bUploadView> {
  const row = await requireUpload(ctx, id, true);
  if (row.discardedAt !== null) throw gst2bUploadStateInvalid('discarded');
  if (row.period !== null) await repo.lockPeriod(ctx.client, ctx.companyId, row.period);
  await repo.markDiscarded(ctx.client, ctx.companyId, id, ctx.actor.userId);
  let reactivated: string | null = null;
  if (row.isActive && row.period !== null) {
    await repo.clearSupersededBy(ctx.client, ctx.companyId, id);
    reactivated = await repo.findPreviousReady(ctx.client, ctx.companyId, row.period, id, id);
    if (reactivated) await repo.activate(ctx.client, ctx.companyId, reactivated);
  }
  await audit(ctx, AUDIT_ACTIONS.GST_2B_DISCARDED, id, { period: row.period, wasActive: row.isActive, reactivatedUploadId: reactivated });
  return toView(await requireUpload(ctx, id));
}

/** Only a failed, undiscarded upload; back to `queued`, a new round, queued after commit. */
export async function retry(ctx: GstCtx, id: string): Promise<Gst2bUploadView> {
  const row = await requireUpload(ctx, id, true);
  if (row.discardedAt !== null) throw gst2bUploadStateInvalid('discarded');
  if (row.status !== 'failed') throw gst2bUploadStateInvalid(row.status);
  await repo.resetForRetry(ctx.client, ctx.companyId, id);
  enqueueAfterCommit(ctx, id, `r${Date.now()}`);
  return toView(await requireUpload(ctx, id));
}
