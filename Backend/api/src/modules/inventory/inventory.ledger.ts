import { KIND_META, type StockWarning } from '@books/shared';
import { Decimal } from 'decimal.js';

import { mapInventoryDbError } from './inventory.errors.js';
import type { LotLine, LotResult } from './inventory.lots.rules.js';
import { planLots, saveLots } from './inventory.lots.service.js';
import * as repo from './inventory.repository.js';
import { getStockSource } from './inventory.sources.js';
import type {
  InventoryCtx,
  MovementLineInput,
  PreviewMovementsResult,
  QuantityOnHandQuery,
  QuantityRow,
  RecordMovementsInput,
  RecordMovementsResult,
  StockSource,
  VoidMovementsResult,
} from './inventory.types.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as settingsService from '../settings/settings.service.js';

/**
 * THE stock-write path (T-1201 D9). `recordMovements` is the only function in the
 * codebase that inserts into `stock_movements` (the repository helper it calls is
 * private to this module); transfers and adjustments now, and challans, invoices,
 * bills and returns later, all enter the stock ledger through it. Like
 * `accountingService.postVoucher()` for money: do not add a second door.
 *
 * It posts no voucher (M14 core posts nothing; stock value reaching the books is
 * T-1206, blocked on Q-INV-07). Runs in the caller's transaction; never commits.
 */

const FEATURE_KEY = 'inventory';
const QTY_SCALE = 4;

type PreparedLine = MovementLineInput & { quantityDec: Decimal; unitCostDec: Decimal | null; itemName: string };

async function assertInventoryEnabled(ctx: InventoryCtx): Promise<void> {
  if (!(await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, FEATURE_KEY))) {
    throw new AppError('INVENTORY_DISABLED');
  }
}

function assertSource(source: StockSource): void {
  const def = getStockSource(source.type);
  if (!def) throw new Error(`Stock source "${source.type}" is not registered (registerStockSource).`);
  if (def.ownerModule !== source.module) {
    throw new Error(`Stock source "${source.type}" belongs to "${def.ownerModule}", not "${source.module}".`);
  }
}

/** Shape rules that are programming errors for the caller, not user errors. */
function prepareLines(lines: MovementLineInput[]): PreparedLine[] {
  if (lines.length === 0) throw new Error('recordMovements: at least one line is required.');
  return lines.map((l) => {
    const meta = KIND_META[l.kind];
    if (meta.direction !== l.direction) {
      throw new Error(`recordMovements: kind "${l.kind}" is an "${meta.direction}" movement, not "${l.direction}".`);
    }
    const quantityDec = new Decimal(l.quantity);
    if (!quantityDec.isFinite() || quantityDec.lte(0) || quantityDec.decimalPlaces() > QTY_SCALE) {
      throw new Error(`recordMovements: quantity "${l.quantity}" must be a positive decimal with at most ${QTY_SCALE} places.`);
    }
    let unitCostDec: Decimal | null = null;
    if (l.unitCost !== undefined && l.unitCost !== null) {
      unitCostDec = new Decimal(l.unitCost);
      if (!unitCostDec.isFinite() || unitCostDec.isNegative()) throw new Error('recordMovements: unitCost must be a non-negative decimal.');
      if (l.direction !== 'in' || !meta.valued) throw new Error(`recordMovements: a "${l.kind}" movement carries no unit cost.`);
    }
    return { ...l, quantityDec, unitCostDec, itemName: '' };
  });
}

/** Items exist, are active goods; godowns exist and are active (D9, in that order). */
async function assertStockable(ctx: InventoryCtx, lines: PreparedLine[]): Promise<void> {
  const itemIds = [...new Set(lines.map((l) => l.itemId))];
  const items = new Map((await mastersService.getStockItems(ctx.client, ctx.companyId, itemIds)).map((i) => [i.id, i]));
  for (const id of itemIds) {
    const item = items.get(id);
    if (!item) throw new AppError('MASTERS_ITEM_NOT_FOUND');
    if (item.itemType !== 'goods' || item.status !== 'active') {
      throw new AppError('INVENTORY_ITEM_NOT_STOCKABLE', { item: item.name });
    }
  }
  for (const l of lines) l.itemName = items.get(l.itemId)!.name;
  const godownIds = [...new Set(lines.map((l) => l.godownId))];
  const godowns = new Map((await repo.findGodownsByIds(ctx.client, ctx.companyId, godownIds)).map((g) => [g.id, g]));
  for (const id of godownIds) {
    const godown = godowns.get(id);
    if (!godown) throw new AppError('INVENTORY_GODOWN_NOT_FOUND');
    if (godown.status !== 'active') throw new AppError('INVENTORY_GODOWN_INACTIVE', { godown: godown.name });
  }
}

const toLotLines = (lines: PreparedLine[]): LotLine[] =>
  lines.map((l) => ({
    itemId: l.itemId,
    itemName: l.itemName,
    godownId: l.godownId,
    direction: l.direction,
    kind: l.kind,
    quantity: l.quantityDec,
    lots: l.lots,
    sameLotsAsPrevious: l.sameLotsAsPrevious,
  }));

const lotWarnings = (plan: LotResult | null): StockWarning[] =>
  (plan?.missing ?? []).map((m) => ({ code: 'STOCK_LOT_MISSING' as const, params: { itemId: m.itemId, item: m.item, quantity: m.quantity } }));

function toWarnings(runs: repo.NegativeRun[]): StockWarning[] {
  return runs.map((r) => ({
    code: 'STOCK_GOES_NEGATIVE' as const,
    params: { itemId: r.itemId, godownId: r.godownId, date: r.date, quantity: r.quantity },
  }));
}

function distinctPairs(rows: Array<{ itemId: string; godownId: string }>): repo.StockPair[] {
  const seen = new Map<string, repo.StockPair>();
  for (const r of rows) seen.set(`${r.itemId}|${r.godownId}`, { itemId: r.itemId, godownId: r.godownId });
  return [...seen.values()];
}

/** Q-INV-05 A: only an outflow can push stock below zero, so only out lines are probed. */
function outPairs(lines: PreparedLine[]): repo.StockPair[] {
  return distinctPairs(lines.filter((l) => l.direction === 'out'));
}

async function validate(ctx: InventoryCtx, source: StockSource, input: RecordMovementsInput, dryRun: boolean): Promise<PreparedLine[]> {
  assertSource(source);
  const lines = prepareLines(input.lines);
  await assertInventoryEnabled(ctx);
  await accountingService.assertDocumentDate(ctx, input.date, { dryRun });
  await assertStockable(ctx, lines);
  return lines;
}

/** Read-only dry run of `recordMovements`: the same errors and warnings, nothing written (D9). */
export async function previewMovements(
  ctx: InventoryCtx,
  source: StockSource,
  input: RecordMovementsInput,
): Promise<PreviewMovementsResult> {
  const lines = await validate(ctx, source, input, true);
  const hypothetical = lines.map((l) => ({
    itemId: l.itemId,
    godownId: l.godownId,
    movementDate: input.date,
    direction: l.direction,
    quantity: l.quantityDec.toFixed(QTY_SCALE),
  }));
  const runs = await repo.findNegativeRuns(ctx.client, ctx.companyId, outPairs(lines), input.date, hypothetical);
  try {
    return { warnings: [...lotWarnings(await planLots(ctx, input.date, toLotLines(lines), true)), ...toWarnings(runs)], lotError: null };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return { warnings: [{ code: 'STOCK_LOT_PROBLEM', params: { reason: error.reason, ...error.params } }, ...toWarnings(runs)], lotError: error };
  }
}

/** The one writer of the stock ledger. Returns the new movement ids and any negative-stock warnings. */
export async function recordMovements(
  ctx: InventoryCtx,
  source: StockSource,
  input: RecordMovementsInput,
): Promise<RecordMovementsResult> {
  const lines = await validate(ctx, source, input, false);
  const lotLines = toLotLines(lines);
  const plan = await planLots(ctx, input.date, lotLines, false);
  let movementIds: string[];
  try {
    movementIds = await repo.insertStockMovements(
      ctx.client,
      ctx.companyId,
      lines.map((l) => ({
        itemId: l.itemId,
        godownId: l.godownId,
        movementDate: input.date,
        kind: l.kind,
        direction: l.direction,
        quantity: l.quantityDec.toFixed(QTY_SCALE),
        unitCost: l.unitCostDec ? l.unitCostDec.toFixed(QTY_SCALE) : null,
        sourceModule: source.module,
        sourceType: source.type,
        sourceId: source.id,
        sourceLineId: l.sourceLineId ?? null,
        createdBy: ctx.actor.userId,
      })),
    );
  } catch (err) {
    throw mapInventoryDbError(err) ?? err;
  }
  if (plan) await saveLots(ctx, plan, lotLines, movementIds);
  const lots = new Map((plan?.perLine ?? []).flatMap((picks, i) => (lines[i]!.sourceLineId && picks.length > 0 ? [[lines[i]!.sourceLineId, picks] as const] : [])));
  const runs = await repo.findNegativeRuns(ctx.client, ctx.companyId, outPairs(lines), input.date, []);
  return { movementIds, warnings: [...lotWarnings(plan), ...toWarnings(runs)], lots };
}

/**
 * Voids every live movement of a source document (D4: history stays visible, nothing is
 * deleted). Every movement date must be open (D11). Voiding an inflow can leave stock
 * negative, so warnings are returned, never blocking.
 */
export async function voidMovements(ctx: InventoryCtx, source: StockSource, reason: string): Promise<VoidMovementsResult> {
  assertSource(source);
  const live = await repo.lockLiveMovementsOfSource(ctx.client, ctx.companyId, source.type, source.id);
  if (live.length === 0) return { voidedCount: 0, warnings: [] };
  const dates = [...new Set(live.map((m) => m.movementDate))].sort();
  for (const date of dates) await accountingService.assertDocumentDate(ctx, date, { dryRun: true });
  let voidedCount: number;
  try {
    voidedCount = await repo.stampMovementsVoided(ctx.client, ctx.companyId, live.map((m) => m.id), ctx.actor.userId, reason);
  } catch (err) {
    throw mapInventoryDbError(err) ?? err;
  }
  const first = dates[0];
  const runs = first ? await repo.findNegativeRuns(ctx.client, ctx.companyId, distinctPairs(live), first, []) : [];
  return { voidedCount, warnings: toWarnings(runs) };
}

/**
 * The shared quantity read (D10): per goods item, opening stock from the item master
 * (D7: its virtual opening movement sits in the default godown) plus live movements
 * dated on or before `asOf`. Voided rows never count. M5/M6 call this for availability.
 */
export async function quantityOnHand(ctx: InventoryCtx, query: QuantityOnHandQuery): Promise<QuantityRow[]> {
  const settings = await accountingService.getSettings(ctx);
  let includeOpening = query.asOf >= settings.booksStartDate;
  if (includeOpening && query.godownId) {
    const defaultGodown = await repo.findDefaultGodown(ctx.client, ctx.companyId);
    includeOpening = defaultGodown?.id === query.godownId;
  }
  return repo.sumQuantityOnHand(ctx.client, {
    companyId: ctx.companyId,
    itemIds: query.itemIds ?? null,
    godownId: query.godownId ?? null,
    asOf: query.asOf,
    includeOpening,
  });
}
