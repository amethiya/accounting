import type {
  AdjustmentBody,
  AdjustmentDetail,
  InventoryDocSummary,
  ListInventoryDocsQuery,
  Paginated,
  StockWarning,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as docRepo from './inventory.documents.repository.js';
import {
  audit,
  discardDocument,
  draftWarnings,
  lineIssue,
  loadDoc,
  lockHeader,
  postDocument,
  replayOf,
  validateDocument,
  type AdjustmentDoc,
} from './inventory.documents.service.js';
import { withInventoryErrors } from './inventory.errors.js';
import { cleanLots } from './inventory.lots.service.js';
import * as repo from './inventory.repository.js';
import type { InventoryCtx } from './inventory.types.js';
import { AppError } from '../../common/errors.js';
import type { IdempotencyInput } from '../../common/idempotency.js';
import * as mastersService from '../masters/masters.service.js';
import * as reviewService from '../review/review.service.js';
import * as settingsService from '../settings/settings.service.js';

/**
 * T-1204: stock adjustments (create, edit, discard, read). Posting and voiding are the shared
 * `postDocument` / `voidDocument`. Nothing here writes the stock ledger.
 */
const TYPE = 'stock_adjustment' as const;
const fixed4 = (v: string): string => new Decimal(v).toFixed(4);

/**
 * Turns the request body into the document the validation and posting paths share:
 *   - D9: with `multi_godown` off a line may omit `godownId` (the default godown is used);
 *   - D7: `unitCost` is a value field. A caller who cannot see values may not send it (403),
 *     and on an edit their line keeps the cost an accountant typed (matched on item + godown + direction).
 */
async function docOf(
  ctx: InventoryCtx,
  body: AdjustmentBody,
  opts: { valuesVisible: boolean; existing?: docRepo.AdjustmentLineRow[] },
): Promise<AdjustmentDoc> {
  const multi = await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'multi_godown');
  const defaultGodown = multi ? null : await repo.findDefaultGodown(ctx.client, ctx.companyId);
  const stored = new Map((opts.existing ?? []).map((l) => [`${l.itemId}|${l.godownId}|${l.direction}`, l.unitCost]));

  const lots = await cleanLots(ctx, body.lines);

  return {
    type: TYPE,
    date: body.date,
    narration: body.narration?.length ? body.narration : null,
    lines: body.lines.map((l, i) => {
      if (l.unitCost !== undefined) {
        if (!opts.valuesVisible) throw new AppError('INVENTORY_VALUE_FIELD_FORBIDDEN');
        if (l.direction !== 'in') throw lineIssue(i, 'unitCost', 'NOT_ALLOWED');
      }
      const godownId = l.godownId ?? defaultGodown?.id;
      if (!godownId) throw lineIssue(i, 'godownId', 'REQUIRED');
      let unitCost: string | null = l.unitCost !== undefined ? fixed4(l.unitCost) : null;
      if (l.unitCost === undefined && !opts.valuesVisible && l.direction === 'in') {
        unitCost = stored.get(`${l.itemId}|${godownId}|in`) ?? null;
      }
      return {
        itemId: l.itemId,
        godownId,
        direction: l.direction,
        quantity: fixed4(l.quantity),
        unitCost,
        reason: l.reason,
        narration: l.narration?.length ? l.narration : null,
        lots: lots[i]!,
      };
    }),
  };
}

// ------------------------------------------------------------------- views

async function summaries(ctx: InventoryCtx, headers: docRepo.ListedHeader[]): Promise<InventoryDocSummary[]> {
  // T-1205 D5/T-1204 D10: one batched lookup per page.
  const reviewHeads = await reviewService.getReviewHeads(ctx.client, ctx.companyId, TYPE, headers.map((h) => h.id));
  const names = await docRepo.listUserNames(ctx.client, headers.map((h) => h.createdBy));
  return headers.map((h) => ({
    id: h.id,
    type: TYPE,
    number: h.number,
    date: h.date,
    status: h.status,
    narration: h.narration,
    lineCount: h.lineCount,
    createdBy: { id: h.createdBy, name: names.get(h.createdBy) ?? '' },
    createdAt: h.createdAt,
    postedAt: h.postedAt,
    review: reviewHeads.get(h.id) ?? null,
  }));
}

async function detailOf(ctx: InventoryCtx, header: docRepo.HeaderRow, doc: AdjustmentDoc, valuesVisible: boolean): Promise<AdjustmentDetail> {
  const [summary] = await summaries(ctx, [{ ...header, lineCount: doc.lines.length }]);
  const items = new Map((await mastersService.getStockItems(ctx.client, ctx.companyId, doc.lines.map((l) => l.itemId))).map((i) => [i.id, i]));
  const godowns = new Map((await repo.findGodownsByIds(ctx.client, ctx.companyId, doc.lines.map((l) => l.godownId))).map((g) => [g.id, g]));
  return {
    ...summary!,
    version: header.version,
    lines: doc.lines.map((l, i) => {
      const item = items.get(l.itemId);
      return {
        lineNo: i + 1,
        item: { id: l.itemId, name: item?.name ?? '', code: item?.code ?? null, unit: item?.unit ?? '' },
        godown: { id: l.godownId, name: godowns.get(l.godownId)?.name ?? '' },
        direction: l.direction,
        quantity: l.quantity,
        // HANDOFF §5.3 / T-1201 D14: cost is null unless the caller may see values.
        unitCost: valuesVisible ? l.unitCost : null,
        reason: l.reason,
        narration: l.narration,
        lots: l.lots,
      };
    }),
    warnings: await draftWarnings(ctx, header, doc),
    voidReason: header.voidReason,
    valuesVisible,
  };
}

export async function viewAdjustment(
  ctx: InventoryCtx,
  id: string,
  valuesVisible: boolean,
  warnings?: StockWarning[],
): Promise<{ adjustment: AdjustmentDetail; warnings: StockWarning[] }> {
  const header = await docRepo.findHeader(ctx.client, ctx.companyId, TYPE, id);
  if (!header) throw new AppError('INVENTORY_DOCUMENT_NOT_FOUND');
  const doc = (await loadDoc(ctx, header)) as AdjustmentDoc;
  const adjustment = await detailOf(ctx, header, doc, valuesVisible);
  return { adjustment, warnings: warnings ?? adjustment.warnings };
}

export async function listAdjustments(ctx: InventoryCtx, query: ListInventoryDocsQuery): Promise<Paginated<InventoryDocSummary>> {
  const { rows, total } = await docRepo.listHeaders(ctx.client, ctx.companyId, TYPE, query);
  return {
    data: await summaries(ctx, rows),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

export async function getAdjustment(ctx: InventoryCtx, id: string, valuesVisible: boolean): Promise<AdjustmentDetail> {
  return (await viewAdjustment(ctx, id, valuesVisible)).adjustment;
}

// ------------------------------------------------------------------ writes

async function insertLines(ctx: InventoryCtx, id: string, doc: AdjustmentDoc): Promise<void> {
  await docRepo.insertAdjustmentLines(ctx.client, ctx.companyId, id, doc.lines);
}

export async function createAdjustment(
  ctx: InventoryCtx,
  body: AdjustmentBody & { post?: boolean },
  opts: { valuesVisible: boolean; idempotency?: IdempotencyInput | undefined },
): Promise<{ adjustment: AdjustmentDetail; warnings: StockWarning[]; replayed?: boolean }> {
  const earlier = await replayOf(ctx, TYPE, opts.idempotency);
  if (earlier) return { ...(await viewAdjustment(ctx, earlier, opts.valuesVisible)), replayed: true };
  const doc = await docOf(ctx, body, opts);
  await validateDocument(ctx, doc);
  const id = await withInventoryErrors(async () => {
    const newId = await docRepo.insertAdjustmentHeader(ctx.client, ctx.companyId, { date: doc.date, narration: doc.narration, createdBy: ctx.actor.userId, idempotency: opts.idempotency });
    await insertLines(ctx, newId, doc);
    return newId;
  });
  await audit(ctx, TYPE, 'created', id, { date: doc.date, lineCount: doc.lines.length });
  if (body.post) {
    const posted = await postDocument(ctx, TYPE, id, { expectedVersion: 1 });
    return viewAdjustment(ctx, id, opts.valuesVisible, posted.warnings);
  }
  return viewAdjustment(ctx, id, opts.valuesVisible);
}

export async function updateAdjustment(
  ctx: InventoryCtx,
  id: string,
  body: AdjustmentBody & { expectedVersion: number },
  opts: { valuesVisible: boolean },
): Promise<{ adjustment: AdjustmentDetail; warnings: StockWarning[] }> {
  const header = await lockHeader(ctx, TYPE, id, { status: 'draft', expectedVersion: body.expectedVersion, action: 'edited' });
  const existing = await docRepo.listAdjustmentLines(ctx.client, ctx.companyId, id);
  const doc = await docOf(ctx, body, { ...opts, existing });
  await validateDocument(ctx, doc, id);
  await withInventoryErrors(async () => {
    await docRepo.deleteLines(ctx.client, ctx.companyId, TYPE, id);
    await insertLines(ctx, id, doc);
    await docRepo.updateDraftHeader(ctx.client, ctx.companyId, TYPE, id, { date: doc.date, narration: doc.narration, updatedBy: ctx.actor.userId });
  });
  await audit(ctx, TYPE, 'updated', id, { date: doc.date, lineCount: doc.lines.length, previousDate: header.date });
  return viewAdjustment(ctx, id, opts.valuesVisible);
}

export async function postAdjustment(
  ctx: InventoryCtx,
  id: string,
  opts: { expectedVersion: number; approvedBy?: string; valuesVisible: boolean },
): Promise<{ adjustment: AdjustmentDetail; warnings: StockWarning[] }> {
  const posted = await postDocument(ctx, TYPE, id, {
    expectedVersion: opts.expectedVersion,
    ...(opts.approvedBy ? { approvedBy: opts.approvedBy } : {}),
  });
  return viewAdjustment(ctx, id, opts.valuesVisible, posted.warnings);
}

export async function discardAdjustment(
  ctx: InventoryCtx,
  id: string,
  expectedVersion: number,
  opts: { valuesVisible: boolean },
): Promise<{ adjustment: AdjustmentDetail }> {
  await discardDocument(ctx, TYPE, id, expectedVersion);
  return { adjustment: (await viewAdjustment(ctx, id, opts.valuesVisible)).adjustment };
}
