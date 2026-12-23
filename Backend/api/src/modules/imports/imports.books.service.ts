import {
  BOOK_IMPORT_MAX_FILES,
  BOOK_IMPORT_SHEET_MAX_BYTES,
  BOOK_IMPORT_XML_MAX_BYTES,
  DEFAULT_BOOK_IMPORT_MAPPING,
  type BookImportListQuery,
  type BookImportListResponse,
  type BookImportRowsQuery,
  type BookImportRowsResponse,
  type BookImportRowView,
  type BookImportView,
  type ConfirmBookImportBody,
  type ImportPurpose,
  type UndoBookImportBody,
  type UpdateBookImportMappingBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import type { PoolClient } from 'pg';

import { importFileTooLarge, importFilesMixed, importFileType, importHasProblems, importNotFound, importNotReady, importStateInvalid, importVersionConflict } from './imports.errors.js';
import * as repo from './imports.repository.js';
import { afterCommit } from '../../common/after-commit.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { AdmissionVia, TenancyContext } from '../../common/context.js';
import { enqueueBookImport, type BookImportJobData } from '../../jobs/queues.js';
import { sniffSpreadsheetOrCsv } from '../../lib/file-signature.js';
import { FileTooLargeError, removeStorageKey, writeStreamToStorage } from '../../lib/file-storage.js';
import { recordOn } from '../audit/audit.service.js';
import * as reviewService from '../review/review.service.js';
import { assertDocumentChangeAllowed } from '../subscriptions/subscriptions.entitlements.js';

/**
 * T-2101: the request side of a book import (upload, look, match, confirm, undo). Runs in the caller's transaction and
 * never reads a file or writes to the books: each of those is a job queued after commit (`imports.run.ts`).
 */
export interface ImportsCtx {
  client: PoolClient;
  companyId: string;
  actor: { userId: string; ip?: string; requestId?: string };
  via: AdmissionVia | null;
  tenancy: TenancyContext;
}

async function audit(ctx: ImportsCtx, action: string, importId: string, summary: Record<string, unknown>): Promise<void> {
  await recordOn(ctx.client, { action, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: 'book_import', entityId: importId, summary }, ctx.actor);
}

export function toView(r: repo.ImportRecord): BookImportView {
  return {
    id: r.id,
    purpose: r.purpose,
    source: r.source,
    status: r.status,
    version: r.version,
    files: r.files.map((f) => ({ name: f.name, sizeBytes: f.sizeBytes })),
    mapping: r.mapping,
    analysis: r.analysis,
    errorCode: r.errorCode,
    errorParams: r.errorParams,
    progressDone: r.progressDone,
    progressTotal: r.progressTotal,
    result: r.result,
    createdBy: { id: r.createdBy, name: r.createdByName },
    createdAt: r.createdAt,
    completedAt: r.completedAt,
    undoneAt: r.undoneAt,
  };
}

async function requireImport(ctx: ImportsCtx, id: string, forUpdate = false): Promise<repo.ImportRecord> {
  const row = await repo.findImport(ctx.client, ctx.companyId, id, forUpdate);
  if (!row) throw importNotFound();
  return row;
}

function enqueueAfterCommit(ctx: ImportsCtx, importId: string, step: BookImportJobData['step'], round: number): void {
  // A failed enqueue leaves the import queued for the start-up sweep.
  afterCommit(ctx.client, async () => {
    await enqueueBookImport({ companyId: ctx.companyId, importId, step }, round).catch((error: unknown) => {
      console.error(`book import ${importId}: could not enqueue (the start-up sweep will): ${error instanceof Error ? error.name : 'error'}`);
    });
  });
}

// ------------------------------------------------------------------ upload

export interface UploadPart {
  filename: string;
  stream: Readable;
  isTruncated: () => boolean;
}

/** XML in UTF-8 or UTF-16 (Tally writes either), with or without a byte-order mark. */
function looksLikeXml(head: Buffer): boolean {
  const utf16 = (head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0x3c && head[1] === 0);
  const swapped = head[0] === 0xfe && head[1] === 0xff;
  const even = head.subarray(0, head.length - (head.length % 2));
  const text = swapped ? Buffer.from(even).swap16().toString('utf16le') : utf16 ? even.toString('utf16le') : head.toString('utf8');
  return /^\uFEFF?\s*</.test(text);
}

function safeFileName(raw: string, extension: string): string {
  // eslint-disable-next-line no-control-regex
  const base = (raw.split(/[\\/]/).pop() ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return (base === '' || base === '.' || base === '..' ? `books.${extension}` : base).slice(0, 255);
}

/** Stores one uploaded file. The caller removes what was stored if the request then fails. */
export async function storeFile(ctx: ImportsCtx, importId: string, part: UploadPart, stored: repo.ImportFile[]): Promise<void> {
  const ext = part.filename.slice(part.filename.lastIndexOf('.') + 1).toLowerCase();
  if ((ext !== 'xml' && ext !== 'xlsx' && ext !== 'csv') || stored.length >= BOOK_IMPORT_MAX_FILES) throw importFileType();
  const maxBytes = ext === 'xml' ? BOOK_IMPORT_XML_MAX_BYTES : BOOK_IMPORT_SHEET_MAX_BYTES;
  const storageKey = `book-imports/${ctx.companyId}/${importId}/${stored.length + 1}.${ext}`;
  let file: Awaited<ReturnType<typeof writeStreamToStorage>>;
  try {
    file = await writeStreamToStorage(storageKey, part.stream, { maxBytes });
  } catch (error) {
    if (error instanceof FileTooLargeError || (error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') throw importFileTooLarge(maxBytes);
    throw error;
  }
  stored.push({ name: safeFileName(part.filename, ext), storageKey, sizeBytes: file.sizeBytes, sha256: file.sha256, extension: ext });
  if (part.isTruncated()) throw importFileTooLarge(maxBytes);
  const typeOk = file.sizeBytes > 0 && (ext === 'xml' ? looksLikeXml(file.head) : sniffSpreadsheetOrCsv(file.head, `x.${ext}`)?.extension === ext);
  if (!typeOk) throw importFileType();
}

export async function create(ctx: ImportsCtx, importId: string, files: repo.ImportFile[], purpose: ImportPurpose): Promise<BookImportView> {
  const xml = files.filter((f) => f.extension === 'xml').length;
  if (xml > 0 && purpose !== 'books') throw importFileType();
  if (xml > 0 && xml < files.length) throw importFilesMixed();
  await repo.insertImport(ctx.client, ctx.companyId, {
    id: importId,
    purpose,
    source: xml > 0 ? 'tally_xml' : 'spreadsheet',
    files,
    mapping: DEFAULT_BOOK_IMPORT_MAPPING,
    createdBy: ctx.actor.userId,
  });
  await audit(ctx, AUDIT_ACTIONS.BOOK_IMPORT_UPLOADED, importId, { purpose, files: files.map((f) => ({ name: f.name, sizeBytes: f.sizeBytes, sha256: f.sha256 })) });
  enqueueAfterCommit(ctx, importId, 'read', 0);
  return toView(await requireImport(ctx, importId));
}

export const newImportId = (): string => randomUUID();

export async function removeFiles(files: repo.ImportFile[], log?: (message: string) => void): Promise<void> {
  for (const f of files) await removeStorageKey(f.storageKey).catch((error: unknown) => log?.(`Could not remove import file ${f.storageKey}: ${String(error)}`));
}

// ------------------------------------------------------------------- reads

export async function list(ctx: ImportsCtx, query: BookImportListQuery): Promise<BookImportListResponse> {
  const { rows, total } = await repo.listImports(ctx.client, ctx.companyId, query);
  return { data: rows.map(toView), page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) };
}

export async function get(ctx: ImportsCtx, id: string): Promise<BookImportView> {
  return toView(await requireImport(ctx, id));
}

const shopTax = (l: { igst: string; cgst: string; sgst: string; cess: string }): string => new Decimal(l.igst).plus(l.cgst).plus(l.sgst).plus(l.cess).toFixed(2);

function toRowView(r: repo.RowRecord): BookImportRowView {
  return {
    id: r.id,
    kind: r.kind,
    title: r.title,
    detail: r.detail,
    date: r.date,
    amount: r.amount,
    side: r.side,
    action: r.action,
    issues: r.issues,
    targetId: r.targetId,
    lines: r.payload.kind === 'entry' ? r.payload.lines : [],
    items: r.payload.kind === 'shop_document' ? r.payload.lines.map((l) => ({ item: l.itemName, hsn: l.hsn, quantity: l.quantity, gstRate: l.taxRate, taxable: l.taxable, tax: shopTax(l) })) : r.payload.kind === 'document' ? r.payload.lines.map((l) => ({ item: l.itemName, hsn: l.hsn, quantity: l.quantity, gstRate: l.gstRate, taxable: l.taxable, tax: l.tax })) : [],
  };
}

export async function listRows(ctx: ImportsCtx, id: string, query: BookImportRowsQuery): Promise<BookImportRowsResponse> {
  await requireImport(ctx, id);
  const { rows, total } = await repo.listRows(ctx.client, ctx.companyId, id, query);
  return { data: rows.map(toRowView), page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) };
}

// ------------------------------------------------------------------ writes

/** New answers on the Match step: the files are read again with them. */
export async function updateMapping(ctx: ImportsCtx, id: string, body: UpdateBookImportMappingBody): Promise<BookImportView> {
  const row = await requireImport(ctx, id, true);
  if (row.status !== 'ready' && row.status !== 'failed') throw importStateInvalid(row.status);
  if (row.version !== body.expectedVersion) throw importVersionConflict();
  await repo.patchImport(ctx.client, ctx.companyId, id, { status: 'queued', mapping: body.mapping, error: null, bump: true });
  await audit(ctx, AUDIT_ACTIONS.BOOK_IMPORT_MAPPED, id, { version: row.version + 1 });
  enqueueAfterCommit(ctx, id, 'read', row.round + 1);
  return toView(await requireImport(ctx, id));
}

/** Whose keys an import needs on top of the route's: those of the invoices, bills or shop sales it makes. */
async function assertMayConfirm(ctx: ImportsCtx, row: repo.ImportRecord, asDrafts: boolean): Promise<void> {
  if (row.purpose === 'books') {
    await reviewService.assertPracticeControlled(ctx, 'manual_voucher');
    return;
  }
  const person = await reviewService.buildReviewCtx({ client: ctx.client, companyId: ctx.companyId, userId: ctx.actor.userId, tenancy: ctx.tenancy });
  const counts = row.analysis?.counts;
  const sides = row.purpose === 'shops' ? (['sales'] as const) : (['sales', 'purchase'] as const).filter((s) => ((s === 'sales' ? counts?.invoice : counts?.bill)?.create ?? 0) > 0);
  for (const side of sides) {
    reviewService.requireKey(person, `${side}.create`);
    if (!asDrafts) reviewService.requireKey(person, `${side}.approve`);
    await assertDocumentChangeAllowed(ctx.client, ctx.companyId, person.via, side);
  }
  // A shop's month reaches the books as plain entries, so nobody may bring one in past the accounting firm.
  if (row.purpose === 'shops') await reviewService.assertDirectPostAllowed(ctx, 'sales_invoice');
}

async function assertMayUndo(ctx: ImportsCtx, row: repo.ImportRecord): Promise<void> {
  if (row.purpose === 'books') {
    await reviewService.assertPracticeControlled(ctx, 'manual_voucher');
    return;
  }
  const person = await reviewService.buildReviewCtx({ client: ctx.client, companyId: ctx.companyId, userId: ctx.actor.userId, tenancy: ctx.tenancy });
  const made = row.result;
  if (row.purpose === 'shops' || (made?.invoices ?? 0) > 0) {
    reviewService.requireKey(person, 'sales.delete');
    await reviewService.assertPostedChangeAllowed(ctx, 'sales_invoice');
  }
  if ((made?.bills ?? 0) > 0) {
    reviewService.requireKey(person, 'purchase.delete');
    await reviewService.assertPostedChangeAllowed(ctx, 'purchase_bill');
  }
}

/**
 * An import posts straight to the books, so it needs the key that posting an entry needs (the route checks it), and in a
 * company whose books an accounting firm controls only that firm may do it.
 */
export async function confirm(ctx: ImportsCtx, id: string, body: ConfirmBookImportBody): Promise<BookImportView> {
  const row = await requireImport(ctx, id, true);
  if (row.status !== 'ready' || !row.analysis) throw importStateInvalid(row.status);
  if (row.version !== body.expectedVersion) throw importVersionConflict();
  if (row.analysis.blockers.length > 0) throw importNotReady();
  const asDrafts = row.purpose === 'documents' && body.asDrafts;
  await assertMayConfirm(ctx, row, asDrafts);
  const { good, errors } = await repo.countRows(ctx.client, ctx.companyId, id);
  if (errors > 0 && !body.leaveOutProblems) throw importHasProblems(errors);
  await repo.patchImport(ctx.client, ctx.companyId, id, {
    status: 'import_queued', mapping: { ...row.mapping, asDrafts }, error: null, leaveOutProblems: body.leaveOutProblems, confirmedBy: ctx.actor.userId, progressDone: 0, progressTotal: good, bump: true,
  });
  await audit(ctx, AUDIT_ACTIONS.BOOK_IMPORT_CONFIRMED, id, { rows: good, leftOut: errors });
  enqueueAfterCommit(ctx, id, 'apply', row.round + 1);
  return toView(await requireImport(ctx, id));
}

export async function discard(ctx: ImportsCtx, id: string): Promise<BookImportView> {
  const row = await requireImport(ctx, id, true);
  if (row.status !== 'ready' && row.status !== 'failed' && row.status !== 'queued') throw importStateInvalid(row.status);
  await repo.patchImport(ctx.client, ctx.companyId, id, { status: 'discarded', bump: true });
  await audit(ctx, AUDIT_ACTIONS.BOOK_IMPORT_DISCARDED, id, {});
  afterCommit(ctx.client, () => removeFiles(row.files, (m) => console.warn(m)));
  return toView(await requireImport(ctx, id));
}

export async function undo(ctx: ImportsCtx, id: string, body: UndoBookImportBody): Promise<BookImportView> {
  const row = await requireImport(ctx, id, true);
  if (row.status !== 'completed') throw importStateInvalid(row.status);
  if (row.version !== body.expectedVersion) throw importVersionConflict();
  await assertMayUndo(ctx, row);
  await repo.patchImport(ctx.client, ctx.companyId, id, { status: 'undo_queued', error: null, undoneBy: ctx.actor.userId, undoReason: body.reason, progressDone: 0, bump: true });
  enqueueAfterCommit(ctx, id, 'undo', row.round + 1);
  return toView(await requireImport(ctx, id));
}
