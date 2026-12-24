import {
  PORTAL_DOWNLOAD_MAX_BYTES,
  PORTAL_FILES_PER_UPLOAD,
  PORTAL_UPLOAD_KINDS,
  PORTAL_UPLOAD_MAX_BYTES,
  portalUploadFields,
  toFieldIssue,
} from '@books/shared';
import type {
  FieldIssue,
  PortalKindCounts,
  PortalStatusBody,
  PortalSummaryView,
  PortalUploadFields,
  PortalUploadKind,
  PortalUploadListQuery,
  PortalUploadListResponse,
  PortalUploadResponse,
  PortalUploadView,
  PortalUseBody,
} from '@books/shared';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';

import { emitPortalEvent } from './customer-portal.events.js';
import * as repo from './customer-portal.uploads.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import { sniffAttachment } from '../../lib/file-signature.js';
import { FileTooLargeError, removeStorageKey, resolveStorageKey, writeStreamToStorage } from '../../lib/file-storage.js';
import { safePathPart, uniquePath, zipStream } from '../../lib/zip.js';
import { recordOn } from '../audit/audit.service.js';
import { safeFileName } from '../client-requests/client-requests.files.service.js';
import type { ClientRequestCtx } from '../client-requests/client-requests.types.js';
import * as receiptsService from '../expenses/expenses.receipts.service.js';
import type { ExpensesCtx } from '../expenses/expenses.types.js';
import { shapeActors } from '../review/review.read.service.js';
import * as statementService from '../statement/statement.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * The papers a customer sends to the accountant: bills, bank statements and other documents, by month. Sending one never
 * touches the books. The accountant marks each as done, asks for it again, or puts it to use (reads a bank statement, or
 * starts an expense from a receipt) through the same checks as adding that file by hand.
 */
export type PortalCtx = ClientRequestCtx;

const has = (ctx: PortalCtx, key: string): boolean => ctx.permissions.has(key as PermissionKey);
const requireKey = (ctx: PortalCtx, key: PermissionKey): void => {
  if (!has(ctx, key)) throw new AppError('RBAC_PERMISSION_MISSING', { permission: key });
};

const canRemove = (ctx: PortalCtx, r: repo.UploadRow): boolean => r.usedId === null && (has(ctx, 'portal.delete') || (r.uploadedBy === ctx.actor.userId && r.status !== 'done'));

async function viewsOf(ctx: PortalCtx, rows: repo.UploadRow[]): Promise<PortalUploadView[]> {
  const refOf = (r: repo.UploadRow) => ({ userId: r.uploadedBy, viaType: r.viaType, viaId: r.viaId });
  const actor = await shapeActors(ctx, rows.map(refOf));
  return rows.map((r) => ({ ...plainView(r), uploadedBy: actor(refOf(r)), canRemove: canRemove(ctx, r) }));
}

export function plainView(r: repo.UploadRow): Omit<PortalUploadView, 'uploadedBy' | 'canRemove'> {
  return {
    id: r.id,
    kind: r.kind,
    period: r.period,
    note: r.note,
    fileName: r.fileName,
    contentType: r.contentType,
    sizeBytes: r.sizeBytes,
    status: r.status,
    statusReason: r.statusReason,
    statusAt: r.statusAt,
    source: r.source,
    used: r.usedAs && r.usedId ? { as: r.usedAs, id: r.usedId } : null,
    createdAt: r.createdAt,
  };
}

async function audit(ctx: PortalCtx, action: string, id: string, summary: Record<string, unknown>): Promise<void> {
  // Never file content.
  await recordOn(ctx.client, { action, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: 'customer_upload', entityId: id, summary }, ctx.actor);
}

// --------------------------------------------------------------------- reads

export async function list(ctx: PortalCtx, q: PortalUploadListQuery): Promise<PortalUploadListResponse> {
  const { rows, total, counts } = await repo.list(ctx.client, { companyId: ctx.companyId }, q);
  return { ...tenancyService.toPaginated(await viewsOf(ctx, rows), total, q.page, q.pageSize), counts };
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
/** This month in India and the ones before it, newest first. */
export function lastMonths(count: number, now = new Date()): string[] {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() - i, 1)).toISOString().slice(0, 7));
}

const NONE: PortalKindCounts = { sales_bill: 0, purchase_bill: 0, expense: 0, bank_statement: 0, other: 0 };

export async function summary(ctx: PortalCtx): Promise<PortalSummaryView> {
  const periods = lastMonths(6);
  const byMonth = await repo.countByMonth(ctx.client, ctx.companyId, periods);
  const firm = await tenancyService.getManagingEngagement(ctx.client, ctx.companyId);
  return {
    accountant: firm?.caFirmName ?? null,
    counts: await repo.countByStatus(ctx.client, ctx.companyId),
    months: periods.map((period) => ({ period, kinds: byMonth.get(period) ?? NONE })),
  };
}

export async function getOne(ctx: PortalCtx, id: string): Promise<repo.UploadRow> {
  const [row] = await repo.findMany(ctx.client, { companyId: ctx.companyId }, [id]);
  if (!row) throw new AppError('PORTAL_UPLOAD_NOT_FOUND');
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

const OLDEST_PAPER_YEARS = 10;

export function parseFields(raw: Record<string, string>): PortalUploadFields {
  const parsed = portalUploadFields.safeParse(raw);
  if (parsed.success) {
    // A paper is for a month that has begun, and not from before the books anyone still keeps.
    const [newest] = lastMonths(1);
    if (newest && parsed.data.period <= newest && Number(parsed.data.period.slice(0, 4)) >= Number(newest.slice(0, 4)) - OLDEST_PAPER_YEARS) return parsed.data;
    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { period: [{ code: 'DATE_OUT_OF_RANGE' }] } });
  }
  const fieldIssues: Record<string, FieldIssue[]> = {};
  for (const issue of parsed.error.issues) (fieldIssues[String(issue.path[0] ?? 'kind')] ??= []).push(toFieldIssue(issue));
  throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues });
}

/** Streams one file to storage and checks what it really is. On any failure its bytes are gone. */
export async function storeFile(ctx: PortalCtx, file: UploadFileInput): Promise<StoredUpload> {
  const id = randomUUID();
  const storageKey = `portal/${ctx.companyId}/${id}`;
  const fileName = safeFileName(file.filename, 'bin');
  const tooLarge = () => new AppError('PORTAL_UPLOAD_TOO_LARGE', { fileName });
  const stored = await writeStreamToStorage(storageKey, file.stream, { maxBytes: PORTAL_UPLOAD_MAX_BYTES }).catch((error: unknown) => {
    throw error instanceof FileTooLargeError || (error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE' ? tooLarge() : error;
  });
  try {
    if (file.isTruncated()) throw tooLarge();
    if (stored.sizeBytes === 0) throw new AppError('PORTAL_UPLOAD_EMPTY', { fileName });
    const sniffed = sniffAttachment(stored.head, fileName, file.mimetype);
    if (!sniffed) throw new AppError('PORTAL_UPLOAD_TYPE_UNSUPPORTED', { fileName });
    return { id, storageKey, fileName: safeFileName(file.filename, sniffed.extension), contentType: sniffed.contentType, sizeBytes: stored.sizeBytes, sha256: stored.sha256 };
  } catch (error) {
    await removeStorageKey(storageKey).catch(() => undefined);
    throw error;
  }
}

export async function removeStored(keys: string[], log?: (message: string) => void): Promise<void> {
  for (const key of keys) await removeStorageKey(key).catch((error: unknown) => log?.(`Could not remove an unused customer file ${key}: ${String(error)}`));
}

/**
 * Keeps the files. One the company already sent is left out and named in the answer, so sending the same photos twice
 * never fails the rest. `drop` lists stored bytes nobody points at.
 */
export async function commitUpload(ctx: PortalCtx, fields: PortalUploadFields, uploads: StoredUpload[], source: 'app' | 'whatsapp' = 'app'): Promise<{ response: PortalUploadResponse; drop: string[] }> {
  if (uploads.length < 1 || uploads.length > PORTAL_FILES_PER_UPLOAD) throw new AppError('PORTAL_UPLOAD_MULTIPART_INVALID');
  const kept: string[] = [];
  const duplicates: string[] = [];
  const drop: string[] = [];
  for (const u of uploads) {
    const added = await repo.insert(ctx.client, { ...u, fields, companyId: ctx.companyId, uploadedBy: ctx.actor.userId, viaType: ctx.via.scopeType, viaId: ctx.via.scopeId, source });
    if (added) kept.push(u.id);
    else {
      duplicates.push(u.fileName);
      drop.push(u.storageKey);
    }
  }
  if (kept.length > 0) {
    await audit(ctx, AUDIT_ACTIONS.PORTAL_PAPERS_SENT, kept[0]!, { kind: fields.kind, period: fields.period, count: kept.length, source });
    if (ctx.via.scopeType === 'company') emitPortalEvent(ctx.client, { kind: 'papers_sent', companyId: ctx.companyId, actorId: ctx.actor.userId, count: kept.length, period: fields.period });
  }
  const rows = await repo.findMany(ctx.client, { companyId: ctx.companyId }, kept);
  rows.sort((a, b) => kept.indexOf(a.id) - kept.indexOf(b.id));
  return { response: { files: await viewsOf(ctx, rows), duplicates }, drop };
}

// ------------------------------------------------------------------- changes

/** The sender says what their own new papers are, or for which month. Used by WhatsApp, where a photo comes without either. */
export async function relabel(ctx: PortalCtx, ids: string[], next: { kind: PortalUploadKind | null; period: string | null }): Promise<repo.UploadRow[]> {
  const moved = await repo.relabel(ctx.client, ctx.companyId, ids, next);
  if (moved.length === 0) return [];
  await audit(ctx, AUDIT_ACTIONS.PORTAL_PAPERS_MOVED, moved[0]!, { kind: next.kind, period: next.period, count: moved.length });
  const rows = await repo.findMany(ctx.client, { companyId: ctx.companyId }, moved);
  // A bank statement can complete a month once it is known to be one.
  if (ctx.via.scopeType === 'company') emitPortalEvent(ctx.client, { kind: 'month_marked', companyId: ctx.companyId, actorId: ctx.actor.userId, count: moved.length, period: rows[0]!.period });
  return rows;
}

export async function remove(ctx: PortalCtx, id: string): Promise<void> {
  const row = await repo.lockOne(ctx.client, ctx.companyId, id);
  if (!row) throw new AppError('PORTAL_UPLOAD_NOT_FOUND');
  if (!canRemove(ctx, row)) throw new AppError('PORTAL_UPLOAD_REMOVE_NOT_ALLOWED');
  await repo.softDelete(ctx.client, ctx.companyId, id, ctx.actor.userId);
  await audit(ctx, AUDIT_ACTIONS.PORTAL_PAPER_REMOVED, id, { kind: row.kind, period: row.period, fileName: row.fileName });
}

export async function mark(ctx: PortalCtx, body: PortalStatusBody): Promise<{ updated: number }> {
  const ids = [...new Set(body.ids)];
  const found = await repo.findMany(ctx.client, { companyId: ctx.companyId }, ids);
  if (found.length !== ids.length) throw new AppError('PORTAL_UPLOAD_NOT_FOUND');
  const reason = body.status === 'resend' ? body.reason : null;
  const changed = await repo.setStatus(ctx.client, ctx.companyId, ids, { status: body.status, reason, userId: ctx.actor.userId });
  if (changed.length > 0) {
    await audit(ctx, AUDIT_ACTIONS.PORTAL_PAPERS_MARKED, changed[0]!, { status: body.status, count: changed.length });
    if (body.status === 'resend') {
      const period = found.find((r) => r.id === changed[0])!.period;
      emitPortalEvent(ctx.client, { kind: 'papers_resend', companyId: ctx.companyId, actorId: ctx.actor.userId, count: changed.length, period });
    }
  }
  return { updated: changed.length };
}

/**
 * Hands the file to the module that knows what to do with it. That module's own key, checks and duplicate rule apply, and
 * it keeps its own copy, so the paper the customer sent never changes. Returns how to undo the copy if the request fails.
 */
export async function use(ctx: PortalCtx, expensesCtx: ExpensesCtx, id: string, body: PortalUseBody): Promise<{ view: PortalUploadView; undo: () => Promise<void> }> {
  const row = await repo.lockOne(ctx.client, ctx.companyId, id);
  if (!row) throw new AppError('PORTAL_UPLOAD_NOT_FOUND');
  if (row.usedId !== null) throw new AppError('PORTAL_UPLOAD_ALREADY_USED');
  const file = { filename: row.fileName, stream: createReadStream(resolveStorageKey(row.storageKey)), isTruncated: () => false };

  let usedId: string;
  let undo: () => Promise<void>;
  if (body.as === 'statement') {
    requireKey(ctx, 'statement.create');
    const outcome = await statementService.uploadStatement(ctx.client, ctx.companyId, ctx.actor, { bankAccountId: body.bankAccountId, ...(body.password ? { password: body.password } : {}) }, file);
    usedId = outcome.accepted.upload.id;
    undo = () => statementService.abandonUpload(outcome);
  } else {
    requireKey(ctx, 'expenses.create');
    const outcome = await receiptsService.upload(expensesCtx, file, null);
    usedId = outcome.receipt.id;
    undo = () => receiptsService.abandonUpload(outcome.storageKey);
  }
  try {
    await repo.markUsed(ctx.client, ctx.companyId, id, { as: body.as, id: usedId, userId: ctx.actor.userId });
    await audit(ctx, AUDIT_ACTIONS.PORTAL_PAPER_USED, id, { as: body.as, usedId, fileName: row.fileName });
    return { view: (await viewsOf(ctx, [await getOne(ctx, id)]))[0]!, undo };
  } catch (error) {
    await undo();
    throw error;
  }
}

// ------------------------------------------------------------------ download

const KIND_FOLDER: Record<PortalUploadKind, string> = {
  sales_bill: 'Sales bills',
  purchase_bill: 'Purchase bills',
  expense: 'Expenses',
  bank_statement: 'Bank statements',
  other: 'Other documents',
};

/** All the chosen papers in one ZIP, in folders: customer (when there are several), month, kind. */
export async function zipOf(client: PortalCtx['client'], whose: repo.Whose, wanted: string[]): Promise<{ stream: Readable; fileName: string }> {
  const ids = [...new Set(wanted)];
  const rows = await repo.findMany(client, whose, ids);
  if (rows.length !== ids.length) throw new AppError('PORTAL_UPLOAD_NOT_FOUND');
  if (rows.reduce((sum, r) => sum + r.sizeBytes, 0) > PORTAL_DOWNLOAD_MAX_BYTES) throw new AppError('PORTAL_DOWNLOAD_TOO_LARGE');
  const companies = new Map<string, string>();
  const usedNames = new Set<string>();
  for (const r of rows) if (!companies.has(r.companyId)) companies.set(r.companyId, uniquePath(safePathPart(r.companyName), usedNames));
  const several = companies.size > 1;
  const used = new Set<string>();
  const entries = [...rows]
    .sort((a, b) => PORTAL_UPLOAD_KINDS.indexOf(a.kind) - PORTAL_UPLOAD_KINDS.indexOf(b.kind))
    .map((r) => ({
      path: uniquePath([...(several ? [companies.get(r.companyId)!] : []), r.period, KIND_FOLDER[r.kind], safePathPart(r.fileName)].join('/'), used),
      modifiedAt: new Date(r.createdAt),
      read: () => readFile(resolveStorageKey(r.storageKey)),
    }));
  const fileName = several ? `Customer papers ${new Date().toISOString().slice(0, 10)}.zip` : `${[...companies.values()][0]!} papers.zip`;
  return { stream: Readable.from(zipStream(entries), { objectMode: false }), fileName };
}
