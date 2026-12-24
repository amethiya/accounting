import {
  EXPENSE_MAX_RECEIPTS,
  receiptExtractionView,
  type ExpenseReceiptListQuery,
  type ExpenseReceiptListResponse,
  type ExpenseReceiptView,
  type ExpenseSuggestion,
  type ReceiptExtractionView,
} from '@books/shared';
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';

import { lockExpense } from './expenses.documents.service.js';
import { withExpensesErrors } from './expenses.errors.js';
import * as repo from './expenses.receipts.repository.js';
import { buildSuggestion, matchTaxRate, matchVendor, normaliseVendorName } from './expenses.receipts.suggest.js';
import type { ExpensesCtx } from './expenses.types.js';
import { afterCommit } from '../../common/after-commit.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { EXPENSE_RECEIPT_MAX_BYTES } from '../../config/constants.js';
import { enqueueExtractReceipt } from '../../jobs/queues.js';
import { sniffPdfOrImage } from '../../lib/file-signature.js';
import { FileTooLargeError, removeStorageKey, writeStreamToStorage } from '../../lib/file-storage.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-1505: receipt capture service (upload, inbox, detail with suggestion, content, retry, unlink, remove).
 * Every function runs in the CALLER's transaction through `ctx.client`; permission keys are checked in the
 * controller except the uploader-or-approver rule of remove (D8). The parser is never called from here:
 * the upload only queues a job after commit (HANDOFF section 6.4, 9.15).
 */

const ENTITY = 'expense_receipt';

/**
 * Who sees which receipts in the inbox (Q-EXP-12, big decision, built-on-recommendation A).
 *  - `'company'` (LIVE): every `expenses.view` holder sees every live receipt of the company, linked or not.
 *  - `'uploader'`: an unlinked receipt is visible to its uploader only; a linked one follows the expense
 *    (the T-1505 interim rule, Q-EXP-12 B).
 * Changing this one constant switches the list, detail, content, retry, unlink, remove and duplicate details.
 */
export const RECEIPT_INBOX_VISIBILITY: 'company' | 'uploader' = 'company';

/** The row filter for the live rule: `null` = no filter (company-wide). */
export function receiptVisibilityScope(ctx: ExpensesCtx): repo.Visibility | null {
  return RECEIPT_INBOX_VISIBILITY === 'company' ? null : { userId: ctx.actor.userId };
}

const actorOf = (ctx: ExpensesCtx) => ({ userId: ctx.actor.userId, ...(ctx.actor.ip ? { ip: ctx.actor.ip } : {}), ...(ctx.actor.requestId ? { requestId: ctx.actor.requestId } : {}) });

async function auditReceipt(ctx: ExpensesCtx, action: string, r: { id: string }, summary: Record<string, unknown>): Promise<void> {
  await recordOn(
    ctx.client,
    { action, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: ENTITY, entityId: r.id, summary },
    actorOf(ctx),
  );
}

/** The client's name without path segments or control characters, at most 200 characters; falls back to `receipt.<ext>`. */
export function safeFileName(raw: string, extension: string): string {
  // eslint-disable-next-line no-control-regex
  const base = (raw.split(/[\\/]/).pop() ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  const name = base === '' || base === '.' || base === '..' ? `receipt.${extension}` : base;
  return name.length > 200 ? name.slice(0, 200) : name;
}

const tooLarge = () => new AppError('EXPENSE_RECEIPT_TOO_LARGE', { maxBytes: EXPENSE_RECEIPT_MAX_BYTES });

function isTooLarge(error: unknown): boolean {
  return error instanceof FileTooLargeError || (typeof error === 'object' && error !== null && (error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE');
}

// ------------------------------------------------------------------- views

function parseExtraction(raw: unknown): ReceiptExtractionView | null {
  if (raw === null || raw === undefined) return null;
  const parsed = receiptExtractionView.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function toView(r: repo.ReceiptFull, names: Map<string, string>, suggestion?: ExpenseSuggestion | null): ExpenseReceiptView {
  return {
    id: r.id,
    fileName: r.fileName,
    contentType: r.contentType,
    sizeBytes: r.sizeBytes,
    status: r.status,
    errorCode: r.errorCode as ExpenseReceiptView['errorCode'],
    attempts: r.attempts,
    expense: r.expenseId && r.expenseStatus ? { id: r.expenseId, number: r.expenseNumber, status: r.expenseStatus } : null,
    uploadedBy: { id: r.uploadedBy, name: names.get(r.uploadedBy) ?? '' },
    createdAt: r.createdAt,
    processedAt: r.processedAt,
    extraction: r.status === 'extracted' ? parseExtraction(r.extraction) : null,
    ...(suggestion !== undefined ? { suggestion } : {}),
  };
}

async function viewOf(ctx: ExpensesCtx, rows: repo.ReceiptFull[], withSuggestion: boolean): Promise<ExpenseReceiptView[]> {
  const names = await repo.userNames(ctx.client, rows.map((r) => r.uploadedBy));
  const out: ExpenseReceiptView[] = [];
  for (const r of rows) {
    const extraction = r.status === 'extracted' ? parseExtraction(r.extraction) : null;
    out.push(toView(r, names, withSuggestion ? (extraction ? await suggestionFor(ctx, extraction) : null) : undefined));
  }
  return out;
}

/** D6: computed on every read so it reflects the current Masters. */
async function suggestionFor(ctx: ExpensesCtx, extraction: ReceiptExtractionView): Promise<ExpenseSuggestion> {
  const company = await tenancyService.getCompanyTaxProfile(ctx.client, ctx.companyId);
  const parties = await mastersService.listSuppliersForMatching(ctx.client, ctx.companyId);
  const rates = (await mastersService.listTaxRates(ctx.client, ctx.companyId, { status: 'active', page: 1, pageSize: 200, sort: 'rate:asc' })).data;
  const vendor = matchVendor(extraction, company.gstin, parties);
  const taxRate = matchTaxRate(extraction, vendor.vendorGstin, rates);

  const nameKey = extraction.vendorName ? normaliseVendorName(extraction.vendorName) : null;
  const candidates = await repo.lastCategoryCandidates(
    ctx.client,
    ctx.companyId,
    vendor.party ? { partyId: vendor.party.id } : { vendorGstin: vendor.vendorGstin, vendorNameKey: nameKey },
  );
  let category: { id: string; name: string } | null = null;
  if (candidates.length > 0) {
    const usable = new Map((await mastersService.getExpenseCategoriesByIds(ctx.client, ctx.companyId, [...new Set(candidates)])).map((c) => [c.id, c]));
    for (const id of candidates) {
      const c = usable.get(id);
      if (c && c.status === 'active' && c.ledgerId !== null) {
        category = { id: c.id, name: c.name };
        break;
      }
    }
  }
  return buildSuggestion({ extraction, vendor, taxRate, category });
}

// ------------------------------------------------------------------ upload

export interface UploadFileInput {
  filename: string;
  stream: Readable;
  isTruncated: () => boolean;
}

export interface UploadOutcome {
  receipt: ExpenseReceiptView;
  storageKey: string;
}

/** D1: store, sniff, fingerprint, optionally link, insert `queued`, queue the job after commit. */
export async function upload(ctx: ExpensesCtx, file: UploadFileInput, expenseId: string | null): Promise<UploadOutcome> {
  if (expenseId !== null) {
    const header = await lockExpense(ctx, expenseId);
    if (header.status !== 'draft') throw new AppError('EXPENSE_RECEIPT_LOCKED');
    if ((await countLive(ctx, expenseId)) >= EXPENSE_MAX_RECEIPTS) throw new AppError('EXPENSE_RECEIPT_LIMIT', { max: EXPENSE_MAX_RECEIPTS });
  }

  const receiptId = randomUUID();
  const storageKey = `expenses/${ctx.companyId}/receipts/${receiptId}`;
  let stored: Awaited<ReturnType<typeof writeStreamToStorage>>;
  try {
    stored = await writeStreamToStorage(storageKey, file.stream, { maxBytes: EXPENSE_RECEIPT_MAX_BYTES });
  } catch (error) {
    if (isTooLarge(error)) throw tooLarge();
    throw error;
  }

  try {
    if (file.isTruncated()) throw tooLarge();
    const sniffed = stored.sizeBytes === 0 ? null : sniffPdfOrImage(stored.head);
    if (!sniffed) throw new AppError('EXPENSE_RECEIPT_TYPE_INVALID', undefined, { fieldIssues: { file: [{ code: 'FILE_TYPE_UNSUPPORTED' }] } });

    // Serialises two uploads of the same bytes, so the duplicate check is exact and the unique index never fires.
    await repo.lockSha(ctx.client, ctx.companyId, stored.sha256);
    const existing = await repo.findLiveBySha(ctx.client, ctx.companyId, stored.sha256);
    if (existing) {
      // Q-EXP-10 A. What the caller may learn about it follows the same visibility as the inbox.
      const scope = receiptVisibilityScope(ctx);
      const visible = scope === null || existing.expenseId !== null || existing.uploadedBy === scope.userId;
      const uploaderName = visible ? ((await repo.userNames(ctx.client, [existing.uploadedBy])).get(existing.uploadedBy) ?? null) : null;
      throw new AppError('EXPENSE_RECEIPT_DUPLICATE', {
        receiptId: visible ? existing.id : null,
        expenseId: visible ? existing.expenseId : null,
        expenseNumber: visible ? existing.expenseNumber : null,
        uploadedByName: uploaderName,
        uploadedAt: visible ? existing.createdAt : null,
      });
    }

    await repo.insert(ctx.client, ctx.companyId, {
      id: receiptId,
      expenseId,
      storageKey,
      fileName: safeFileName(file.filename, sniffed.extension),
      contentType: sniffed.contentType,
      sizeBytes: stored.sizeBytes,
      sha256: stored.sha256,
      uploadedBy: ctx.actor.userId,
    });
    await auditReceipt(ctx, AUDIT_ACTIONS.EXPENSE_RECEIPT_UPLOADED, { id: receiptId }, {
      fileName: safeFileName(file.filename, sniffed.extension),
      sizeBytes: stored.sizeBytes,
      contentType: sniffed.contentType,
      sha256: stored.sha256,
      expenseId,
    });
    if (expenseId !== null) await auditReceipt(ctx, AUDIT_ACTIONS.EXPENSE_RECEIPT_LINKED, { id: receiptId }, { expenseId });

    // After commit: a job cannot be picked up before the row is visible. A failed enqueue leaves the row `queued`
    // for the start-up sweep (D4); the response is still 202.
    const data = { companyId: ctx.companyId, receiptId };
    afterCommit(ctx.client, async () => {
      await enqueueExtractReceipt(data, 0).catch((error: unknown) => {
        console.error(`expense-receipt ${receiptId}: could not enqueue (the start-up sweep will): ${error instanceof Error ? error.name : 'error'}`);
      });
    });

    const row = await repo.findLive(ctx.client, ctx.companyId, receiptId, null);
    const [receipt] = await viewOf(ctx, [row!], false);
    return { receipt: receipt!, storageKey };
  } catch (error) {
    await removeStorageKey(storageKey).catch(() => undefined);
    throw error;
  }
}

async function countLive(ctx: ExpensesCtx, expenseId: string): Promise<number> {
  const { rows } = await ctx.client.query<{ n: string }>(`SELECT count(*)::text AS n FROM expense_receipts WHERE company_id = $1 AND expense_id = $2 AND deleted_at IS NULL`, [ctx.companyId, expenseId]);
  return Number(rows[0]?.n ?? '0');
}

/** The upload succeeded but the request then failed (the transaction rolls back): remove the file, best effort. */
export async function abandonUpload(storageKey: string, log?: (message: string) => void): Promise<void> {
  await removeStorageKey(storageKey).catch((error: unknown) => log?.(`Could not remove orphaned expense receipt ${storageKey}: ${String(error)}`));
}

// ------------------------------------------------------------------- reads

export async function list(ctx: ExpensesCtx, query: ExpenseReceiptListQuery): Promise<ExpenseReceiptListResponse> {
  const { rows, total, uploaders } = await repo.list(ctx.client, ctx.companyId, {
    visibility: receiptVisibilityScope(ctx),
    uploaderId: query.uploadedBy === 'me' ? ctx.actor.userId : query.uploadedBy,
    status: query.status,
    linked: query.linked,
    from: query.from,
    to: query.to,
    order: query.order,
    page: query.page,
    pageSize: query.pageSize,
  });
  const names = await repo.userNames(ctx.client, uploaders.map((u) => u.id));
  return {
    data: await viewOf(ctx, rows, false),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    uploaders: uploaders.map((u) => ({ id: u.id, name: names.get(u.id) ?? '', count: u.count })),
  };
}

async function requireVisible(ctx: ExpensesCtx, id: string, forUpdate = false): Promise<repo.ReceiptFull> {
  const row = await repo.findLive(ctx.client, ctx.companyId, id, receiptVisibilityScope(ctx), forUpdate);
  if (!row) throw new AppError('EXPENSE_RECEIPT_NOT_FOUND');
  return row;
}

export async function get(ctx: ExpensesCtx, id: string): Promise<ExpenseReceiptView> {
  const row = await requireVisible(ctx, id);
  return (await viewOf(ctx, [row], true))[0]!;
}

/** For the content route: the live, visible receipt. */
export async function getForContent(ctx: ExpensesCtx, id: string): Promise<repo.ReceiptFull> {
  return requireVisible(ctx, id);
}

// ------------------------------------------------------------------ writes

/** D10: only a failed receipt; back to `queued`, a new round, queued after commit. */
export async function retry(ctx: ExpensesCtx, id: string): Promise<ExpenseReceiptView> {
  const row = await requireVisible(ctx, id, true);
  if (row.status !== 'failed') throw new AppError('EXPENSE_RECEIPT_STATE_INVALID', { status: row.status });
  await repo.resetForRetry(ctx.client, ctx.companyId, id);
  const data = { companyId: ctx.companyId, receiptId: id };
  afterCommit(ctx.client, async () => {
    await enqueueExtractReceipt(data, `r${Date.now()}`).catch((error: unknown) => {
      console.error(`expense-receipt ${id}: could not enqueue the retry (the start-up sweep will): ${error instanceof Error ? error.name : 'error'}`);
    });
  });
  return (await viewOf(ctx, [(await requireVisible(ctx, id))], true))[0]!;
}

/**
 * Locks the expense a receipt is linked to (if any) then the receipt, so the state checks below are exact.
 * Lock order is always expense first, then receipt.
 */
async function lockForChange(ctx: ExpensesCtx, id: string): Promise<{ row: repo.ReceiptFull; expenseStatus: string | null }> {
  const peek = await requireVisible(ctx, id);
  let expenseStatus: string | null = null;
  if (peek.expenseId !== null) expenseStatus = (await lockExpense(ctx, peek.expenseId)).status;
  const row = await requireVisible(ctx, id, true);
  if (row.expenseId !== peek.expenseId) throw new AppError('EXPENSE_RECEIPT_STATE_INVALID', { status: 'changed' });
  return { row, expenseStatus };
}

/** D8: unlink while the expense is a draft; evidence, not content, so no version bump. */
export function unlink(ctx: ExpensesCtx, id: string): Promise<ExpenseReceiptView> {
  return withExpensesErrors(() => unlinkImpl(ctx, id));
}

async function unlinkImpl(ctx: ExpensesCtx, id: string): Promise<ExpenseReceiptView> {
  const { row, expenseStatus } = await lockForChange(ctx, id);
  if (row.expenseId === null) throw new AppError('EXPENSE_RECEIPT_STATE_INVALID', { status: 'unlinked' });
  if (expenseStatus !== 'draft') throw new AppError('EXPENSE_RECEIPT_LOCKED');
  await repo.unlink(ctx.client, ctx.companyId, id);
  await auditReceipt(ctx, AUDIT_ACTIONS.EXPENSE_RECEIPT_UNLINKED, row, { expenseId: row.expenseId });
  // Not requireVisible: under the 'uploader' rule an unlinked receipt would be hidden from a non-uploader and roll this back.
  const after = await repo.findLive(ctx.client, ctx.companyId, id, null);
  if (!after) throw new AppError('EXPENSE_RECEIPT_NOT_FOUND');
  return (await viewOf(ctx, [after], true))[0]!;
}

/**
 * D8: soft delete by the uploader or an `expenses.approve` holder, only while unlinked or linked to a draft.
 * The file stays on disk (no purge until Q-PROC-05 is answered).
 */
export function remove(ctx: ExpensesCtx, id: string): Promise<void> {
  return withExpensesErrors(() => removeImpl(ctx, id));
}

async function removeImpl(ctx: ExpensesCtx, id: string): Promise<void> {
  const { row, expenseStatus } = await lockForChange(ctx, id);
  if (row.expenseId !== null && expenseStatus !== 'draft') throw new AppError('EXPENSE_RECEIPT_LOCKED');
  if (row.uploadedBy !== ctx.actor.userId && !ctx.permissions.has('expenses.approve')) {
    throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'expenses.approve' });
  }
  await repo.softDelete(ctx.client, ctx.companyId, id, ctx.actor.userId);
  await auditReceipt(ctx, AUDIT_ACTIONS.EXPENSE_RECEIPT_REMOVED, row, { expenseId: row.expenseId, fileName: row.fileName, sha256: row.sha256 });
}
