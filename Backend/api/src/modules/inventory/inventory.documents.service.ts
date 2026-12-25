import { INVENTORY_DOC_TYPES, KIND_META, type FieldIssue, type InventoryDocType, type LotPickView, type StockWarning } from '@books/shared';

import * as docRepo from './inventory.documents.repository.js';
import { withInventoryErrors } from './inventory.errors.js';
import { previewMovements, recordMovements, voidMovements } from './inventory.ledger.js';
import { registerStockSource } from './inventory.sources.js';
import type { InventoryCtx, MovementLineInput } from './inventory.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import type { IdempotencyInput } from '../../common/idempotency.js';
import * as accountingService from '../accounting/accounting.service.js';
import { recordOn } from '../audit/audit.service.js';
import * as numberingService from '../numbering/numbering.service.js';
import * as settingsService from '../settings/settings.service.js';

/**
 * T-1204: the shared core of stock transfers and stock adjustments (D1, D2, D4, D6).
 * `postDocument` and `voidDocument` are the ONLY callers of `recordMovements` /
 * `voidMovements` for these two source types; the per-type services (create, edit,
 * discard) never touch the stock ledger. T-1205's review adapters call `postDocument`
 * on approval. Everything runs in the caller's transaction; permission and review
 * decisions are taken by the controller.
 */

export const MAX_LINES = 500;

export interface TransferDoc {
  type: 'stock_transfer';
  date: string;
  narration: string | null;
  fromGodownId: string;
  toGodownId: string;
  lines: Array<{ id?: string; itemId: string; quantity: string; narration: string | null; lots: LotPickView[] }>;
}

export interface AdjustmentDoc {
  type: 'stock_adjustment';
  date: string;
  narration: string | null;
  lines: Array<{
    id?: string;
    itemId: string;
    godownId: string;
    direction: 'in' | 'out';
    quantity: string;
    unitCost: string | null;
    reason: docRepo.AdjustmentLineRow['reason'];
    narration: string | null;
    lots: LotPickView[];
  }>;
}

export type StockDoc = TransferDoc | AdjustmentDoc;

/** A fresh-document placeholder for the dry run's source id (it is never persisted). */
const NEW_DOC_ID = '00000000-0000-4000-8000-000000000000';

const SERIES_KEY = (type: InventoryDocType): string => `inventory.${type}`;

export const AUDIT_BY_TYPE = {
  stock_transfer: {
    created: AUDIT_ACTIONS.INVENTORY_STOCK_TRANSFER_CREATED,
    updated: AUDIT_ACTIONS.INVENTORY_STOCK_TRANSFER_UPDATED,
    posted: AUDIT_ACTIONS.INVENTORY_STOCK_TRANSFER_POSTED,
    discarded: AUDIT_ACTIONS.INVENTORY_STOCK_TRANSFER_DISCARDED,
    voided: AUDIT_ACTIONS.INVENTORY_STOCK_TRANSFER_VOIDED,
  },
  stock_adjustment: {
    created: AUDIT_ACTIONS.INVENTORY_STOCK_ADJUSTMENT_CREATED,
    updated: AUDIT_ACTIONS.INVENTORY_STOCK_ADJUSTMENT_UPDATED,
    posted: AUDIT_ACTIONS.INVENTORY_STOCK_ADJUSTMENT_POSTED,
    discarded: AUDIT_ACTIONS.INVENTORY_STOCK_ADJUSTMENT_DISCARDED,
    voided: AUDIT_ACTIONS.INVENTORY_STOCK_ADJUSTMENT_VOIDED,
  },
} as const;

export type AuditStep = keyof (typeof AUDIT_BY_TYPE)['stock_transfer'];

export async function audit(
  ctx: InventoryCtx,
  type: InventoryDocType,
  step: AuditStep,
  id: string,
  summary: Record<string, unknown>,
): Promise<void> {
  await recordOn(
    ctx.client,
    { action: AUDIT_BY_TYPE[type][step], scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: type, entityId: id, summary },
    { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId },
  );
}

/** The id of the document this key already made, or null for a new one. The same key with other content is refused. */
export async function replayOf(ctx: InventoryCtx, type: InventoryDocType, idempotency: IdempotencyInput | undefined): Promise<string | null> {
  if (!idempotency) return null;
  const earlier = await docRepo.findByIdempotencyKey(ctx.client, ctx.companyId, type, idempotency.key);
  if (earlier && earlier.hash !== idempotency.hash) throw new AppError('INVENTORY_IDEMPOTENCY_MISMATCH');
  return earlier?.id ?? null;
}

// ------------------------------------------------------------ source lookup

for (const type of INVENTORY_DOC_TYPES) {
  registerStockSource(type, {
    ownerModule: 'inventory',
    documentNumbers: (client, companyId, ids) => docRepo.documentNumbers(client, companyId, type, ids),
  });
}

// --------------------------------------------------------------- loading

export async function loadDoc(ctx: InventoryCtx, header: docRepo.HeaderRow): Promise<StockDoc> {
  if (header.type === 'stock_transfer') {
    const lines = await docRepo.listTransferLines(ctx.client, ctx.companyId, header.id);
    return {
      type: 'stock_transfer',
      date: header.date,
      narration: header.narration,
      fromGodownId: header.fromGodownId!,
      toGodownId: header.toGodownId!,
      lines: lines.map((l) => ({ id: l.id, itemId: l.itemId, quantity: l.quantity, narration: l.narration, lots: l.lots })),
    };
  }
  const lines = await docRepo.listAdjustmentLines(ctx.client, ctx.companyId, header.id);
  return {
    type: 'stock_adjustment',
    date: header.date,
    narration: header.narration,
    lines: lines.map((l) => ({
      id: l.id,
      itemId: l.itemId,
      godownId: l.godownId,
      direction: l.direction,
      quantity: l.quantity,
      unitCost: l.unitCost,
      reason: l.reason,
      narration: l.narration,
      lots: l.lots,
    })),
  };
}

// ------------------------------------------------------------ the lock step

/**
 * Locks the header `FOR UPDATE` and checks the state and the version (D2). The
 * state is checked first, so a stale write to a final document says "final", not "stale".
 */
export async function lockHeader(
  ctx: InventoryCtx,
  type: InventoryDocType,
  id: string,
  expect: { status: docRepo.HeaderRow['status']; expectedVersion: number; action: string },
): Promise<docRepo.HeaderRow> {
  const header = await docRepo.findHeader(ctx.client, ctx.companyId, type, id, true);
  if (!header) throw new AppError('INVENTORY_DOCUMENT_NOT_FOUND');
  if (header.status !== expect.status) {
    throw new AppError('INVENTORY_DOCUMENT_STATE_INVALID', { status: header.status, action: expect.action });
  }
  if (header.version !== expect.expectedVersion) {
    throw new AppError('INVENTORY_VERSION_CONFLICT', { expected: expect.expectedVersion, current: header.version });
  }
  return header;
}

// ------------------------------------------------------------- validation

function lineIssue(index: number, field: string, code: FieldIssue['code']): AppError {
  return new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { [`lines.${index}.${field}`]: [{ code }] } });
}

/** Maps a document to the ledger movements it writes (D3). Transfers: out of `from`, into `to`, no cost. */
export function toMovementLines(doc: StockDoc): MovementLineInput[] {
  if (doc.type === 'stock_transfer') {
    return doc.lines.flatMap((l) => [
      { itemId: l.itemId, godownId: doc.fromGodownId, direction: 'out' as const, kind: 'transfer_out' as const, quantity: l.quantity, sourceLineId: l.id ?? null, lots: l.lots },
      { itemId: l.itemId, godownId: doc.toGodownId, direction: 'in' as const, kind: 'transfer_in' as const, quantity: l.quantity, sourceLineId: l.id ?? null, sameLotsAsPrevious: true },
    ]);
  }
  return doc.lines.map((l) => {
    const kind = l.direction === 'in' ? ('adjustment_in' as const) : ('adjustment_out' as const);
    return {
      itemId: l.itemId,
      godownId: l.godownId,
      direction: l.direction,
      kind,
      quantity: l.quantity,
      // Only an inflow of a valued kind carries a cost (Q-INV-14 A).
      unitCost: l.direction === 'in' && KIND_META[kind].valued ? l.unitCost : null,
      sourceLineId: l.id ?? null,
      lots: l.lots,
    };
  });
}

/**
 * D4: the one validation every caller shares (create, edit, post, T-1205's `validate`).
 * Read-only. Blocking problems throw; the returned warnings never block.
 */
export async function validateDocument(ctx: InventoryCtx, doc: StockDoc, docId: string = NEW_DOC_ID): Promise<{ warnings: StockWarning[]; lotError: AppError | null }> {
  if (!(await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'inventory'))) throw new AppError('INVENTORY_DISABLED');
  if (doc.lines.length < 1) throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { lines: [{ code: 'TOO_FEW', params: { min: 1 } }] } });
  if (doc.lines.length > MAX_LINES) throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { lines: [{ code: 'TOO_MANY', params: { max: MAX_LINES } }] } });

  if (doc.type === 'stock_transfer') {
    if (!(await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'multi_godown'))) throw new AppError('INVENTORY_MULTI_GODOWN_DISABLED');
    if (doc.fromGodownId === doc.toGodownId) throw new AppError('INVENTORY_SAME_GODOWN');
    const seen = new Set<string>();
    for (const l of doc.lines) {
      if (seen.has(l.itemId)) throw new AppError('INVENTORY_LINE_DUPLICATE');
      seen.add(l.itemId);
    }
  } else {
    const seen = new Set<string>();
    for (const l of doc.lines) {
      const key = `${l.itemId}|${l.godownId}|${l.direction}`;
      if (seen.has(key)) throw new AppError('INVENTORY_LINE_DUPLICATE');
      seen.add(key);
    }
  }

  // Date rules, stockable items, active godowns, and the negative-stock probe (Q-INV-05 A).
  const preview = await previewMovements(ctx, { module: 'inventory', type: doc.type, id: docId }, { date: doc.date, lines: toMovementLines(doc) });
  const warnings: StockWarning[] = [];
  if (doc.date > (await docRepo.today(ctx.client))) warnings.push({ code: 'DATE_IN_FUTURE', params: { date: doc.date } });
  warnings.push(...preview.warnings);
  return { warnings, lotError: preview.lotError };
}

/** Warnings shown on a draft's detail view: validation problems are not this view's business, so they yield none. */
export async function draftWarnings(ctx: InventoryCtx, header: docRepo.HeaderRow, doc: StockDoc): Promise<StockWarning[]> {
  if (header.status !== 'draft') return [];
  try {
    return (await validateDocument(ctx, doc, header.id)).warnings;
  } catch (err) {
    if (err instanceof AppError) return [];
    throw err;
  }
}

// ----------------------------------------------------------------- post

export interface PostOptions {
  expectedVersion: number;
  /** The approver under review; defaults to the poster. */
  approvedBy?: string;
}

/**
 * D2: the single posting entry point (the route and, later, T-1205's `onApproved`).
 * The caller has passed the permission and review gates. A failure anywhere rolls
 * the request's transaction back, number allocation included (gapless, T-0801 D14).
 */
export async function postDocument(
  ctx: InventoryCtx,
  type: InventoryDocType,
  id: string,
  opts: PostOptions,
): Promise<{ warnings: StockWarning[] }> {
  const header = await lockHeader(ctx, type, id, { status: 'draft', expectedVersion: opts.expectedVersion, action: 'posted' });
  const doc = await loadDoc(ctx, header);
  const validated = await validateDocument(ctx, doc, id);

  const { financialYear } = await accountingService.assertDocumentDate(ctx, doc.date);
  const allocated = await numberingService.allocate(ctx.client, {
    companyId: ctx.companyId,
    financialYearId: financialYear.id,
    fyToken: financialYear.token,
    seriesKey: SERIES_KEY(type),
  });
  // The one stock write for this document.
  const recorded = await recordMovements(ctx, { module: 'inventory', type, id }, { date: doc.date, lines: toMovementLines(doc) });
  // The lines keep the batches that really moved, the automatic choices included.
  await docRepo.saveLineLots(ctx.client, ctx.companyId, type, recorded.lots);
  await withInventoryErrors(() =>
    docRepo.markPosted(ctx.client, ctx.companyId, type, id, {
      number: allocated.number,
      seriesKey: allocated.seriesKey,
      seriesSeq: allocated.seq,
      financialYearId: financialYear.id,
      postedBy: ctx.actor.userId,
      approvedBy: opts.approvedBy ?? ctx.actor.userId,
    }),
  );
  await audit(ctx, type, 'posted', id, { number: allocated.number, date: doc.date, lineCount: doc.lines.length });
  const future = validated.warnings.filter((w) => w.code === 'DATE_IN_FUTURE');
  return { warnings: [...future, ...recorded.warnings] };
}

// ----------------------------------------------------------------- void

export async function voidDocument(
  ctx: InventoryCtx,
  type: InventoryDocType,
  id: string,
  opts: { expectedVersion: number; reason: string },
): Promise<{ warnings: StockWarning[] }> {
  const header = await lockHeader(ctx, type, id, { status: 'posted', expectedVersion: opts.expectedVersion, action: 'voided' });
  await accountingService.assertDocumentDate(ctx, header.date, { dryRun: true });
  const voided = await voidMovements(ctx, { module: 'inventory', type, id }, opts.reason);
  await withInventoryErrors(() => docRepo.markVoided(ctx.client, ctx.companyId, type, id, ctx.actor.userId, opts.reason));
  await audit(ctx, type, 'voided', id, { number: header.number, date: header.date, reason: opts.reason });
  return { warnings: voided.warnings };
}

// -------------------------------------------------------------- discard

export async function discardDocument(ctx: InventoryCtx, type: InventoryDocType, id: string, expectedVersion: number): Promise<void> {
  const header = await lockHeader(ctx, type, id, { status: 'draft', expectedVersion, action: 'discarded' });
  await withInventoryErrors(() => docRepo.markDiscarded(ctx.client, ctx.companyId, type, id, ctx.actor.userId));
  await audit(ctx, type, 'discarded', id, { date: header.date });
}

export { lineIssue };
