import {
  STOCK_COUNT_MAX_LINES,
  type Paginated,
  type StockCountBody,
  type StockCountDetail,
  type StockCountItemsBody,
  type StockCountLinesBody,
  type StockCountLineView,
  type StockCountListQuery,
  type StockCountScanResult,
  type StockCountView,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as adjustments from './inventory.adjustments.service.js';
import { scan as scanCode } from './inventory.barcodes.service.js';
import * as repo from './inventory.counts.repository.js';
import { quantityOnHand } from './inventory.ledger.js';
import * as inventoryRepo from './inventory.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { assertRecordVersion, auditModule, isoTime, toPage, type ModuleCtx } from '../../common/module-kit.js';
import * as accountingService from '../accounting/accounting.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as settingsService from '../settings/settings.service.js';

/**
 * Counting sheets (T-6607). The sheet only records what was seen. Finishing it writes the differences into a draft stock
 * adjustment, and that draft goes through the usual check and posting; nothing here touches the stock ledger.
 */

async function assertEnabled(ctx: ModuleCtx): Promise<void> {
  if (!(await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'inventory'))) throw new AppError('INVENTORY_DISABLED');
}

const viewOf = (c: repo.CountRow): StockCountView => ({
  id: c.id,
  date: c.date,
  godown: { id: c.godownId, name: c.godownName },
  status: c.status,
  note: c.note,
  items: c.items,
  counted: c.counted,
  createdBy: c.createdBy,
  createdAt: isoTime(c.createdAt),
  version: c.version,
});

/** While the sheet is open the books are read live; a finished sheet keeps the figures it was finished with. */
async function linesOf(ctx: ModuleCtx, count: repo.CountRow, only?: string): Promise<StockCountLineView[]> {
  const rows = (await repo.listLines(ctx.client, ctx.companyId, count.id)).filter((l) => !only || l.itemId === only);
  const itemIds = rows.map((l) => l.itemId);
  const items = new Map((await mastersService.getStockItems(ctx.client, ctx.companyId, itemIds)).map((i) => [i.id, i]));
  const live = count.status === 'done' || itemIds.length === 0 ? [] : await quantityOnHand(ctx, { asOf: count.date, godownId: count.godownId, itemIds });
  const book = new Map(live.map((r) => [r.itemId, r.quantity]));
  return rows.map((l) => {
    const item = items.get(l.itemId)!;
    const books = l.book ?? book.get(l.itemId) ?? '0.0000';
    return {
      id: l.id,
      item: { id: item.id, name: item.name, code: item.code, barcode: item.barcode, unit: item.unit, groupName: item.groupName },
      book: books,
      counted: l.counted,
      difference: l.counted === null ? null : new Decimal(l.counted).minus(books).toFixed(4),
      note: l.note,
    };
  });
}

async function openCount(ctx: ModuleCtx, id: string): Promise<repo.CountRow> {
  await assertEnabled(ctx);
  await repo.lock(ctx.client, ctx.companyId, id);
  const count = await repo.find(ctx.client, ctx.companyId, id);
  if (!count) throw new AppError('INVENTORY_COUNT_NOT_FOUND');
  if (count.status !== 'open') throw new AppError('INVENTORY_COUNT_CLOSED');
  return count;
}

export async function list(ctx: ModuleCtx, query: StockCountListQuery): Promise<Paginated<StockCountView>> {
  const { rows, total } = await repo.list(ctx.client, ctx.companyId, query);
  return toPage(query, rows.map(viewOf), total);
}

export async function get(ctx: ModuleCtx, id: string): Promise<StockCountDetail> {
  const count = await repo.find(ctx.client, ctx.companyId, id);
  if (!count) throw new AppError('INVENTORY_COUNT_NOT_FOUND');
  const adjustment = count.adjustmentId ? await adjustments.getAdjustment(ctx, count.adjustmentId, false) : null;
  return {
    ...viewOf(count),
    lines: await linesOf(ctx, count),
    adjustment: adjustment ? { id: adjustment.id, number: adjustment.number, status: adjustment.status } : null,
  };
}

export async function create(ctx: ModuleCtx, body: StockCountBody): Promise<StockCountDetail> {
  await assertEnabled(ctx);
  await accountingService.resolveReadDate(ctx, body.date);
  const godown = body.godownId
    ? (await inventoryRepo.findGodownsByIds(ctx.client, ctx.companyId, [body.godownId]))[0]
    : await inventoryRepo.findDefaultGodown(ctx.client, ctx.companyId);
  if (!godown) throw new AppError('INVENTORY_GODOWN_NOT_FOUND');
  if (godown.status !== 'active') throw new AppError('INVENTORY_GODOWN_INACTIVE', { godown: godown.name });

  let items = body.fill === 'empty' ? [] : (await mastersService.listGoodsForStock(ctx.client, ctx.companyId)).filter((i) => i.status === 'active');
  items = items.filter((i) => (!body.groupId || i.groupId === body.groupId) && (!body.categoryId || i.categoryId === body.categoryId));
  if (body.fill === 'in_stock' && items.length > 0) {
    const held = new Set((await quantityOnHand(ctx, { asOf: body.date, godownId: godown.id, itemIds: items.map((i) => i.id) })).filter((r) => !new Decimal(r.quantity).isZero()).map((r) => r.itemId));
    items = items.filter((i) => held.has(i.id));
  }
  if (items.length > STOCK_COUNT_MAX_LINES) throw new AppError('INVENTORY_COUNT_TOO_MANY', { max: STOCK_COUNT_MAX_LINES });

  const id = await repo.insert(ctx.client, ctx.companyId, { date: body.date, godownId: godown.id, note: body.note || null, userId: ctx.actor.userId });
  await repo.addLines(ctx.client, ctx.companyId, id, items.map((i) => i.id));
  await auditModule(ctx, AUDIT_ACTIONS.INVENTORY_STOCK_COUNT_CREATED, 'stock_count', id, { date: body.date, godown: godown.name, items: items.length });
  return get(ctx, id);
}

async function assertRoom(ctx: ModuleCtx, countId: string): Promise<void> {
  if ((await repo.listLines(ctx.client, ctx.companyId, countId)).length > STOCK_COUNT_MAX_LINES) throw new AppError('INVENTORY_COUNT_TOO_MANY', { max: STOCK_COUNT_MAX_LINES });
}

export async function addItems(ctx: ModuleCtx, id: string, body: StockCountItemsBody): Promise<StockCountDetail> {
  const count = await openCount(ctx, id);
  const items = new Map((await mastersService.getStockItems(ctx.client, ctx.companyId, body.itemIds)).map((i) => [i.id, i]));
  for (const itemId of body.itemIds) {
    const item = items.get(itemId);
    if (!item) throw new AppError('MASTERS_ITEM_NOT_FOUND');
    if (item.itemType !== 'goods' || item.status !== 'active') throw new AppError('INVENTORY_ITEM_NOT_STOCKABLE', { item: item.name });
  }
  await repo.addLines(ctx.client, ctx.companyId, count.id, [...items.keys()]);
  await assertRoom(ctx, count.id);
  await repo.touch(ctx.client, ctx.companyId, id, ctx.actor.userId);
  return get(ctx, id);
}

export async function saveLines(ctx: ModuleCtx, id: string, body: StockCountLinesBody): Promise<StockCountDetail> {
  const count = await openCount(ctx, id);
  assertRecordVersion(count.version, body.version);
  const saved = await repo.saveLines(ctx.client, ctx.companyId, id, body.lines.map((l) => ({ ...l, note: l.note || null })));
  if (saved !== body.lines.length) throw new AppError('INVENTORY_COUNT_NOT_FOUND');
  await repo.touch(ctx.client, ctx.companyId, id, ctx.actor.userId);
  return get(ctx, id);
}

/** Two people can scan into one sheet: a scan adds to what is there, whatever version either of them sees. */
export async function scan(ctx: ModuleCtx, id: string, code: string): Promise<StockCountScanResult> {
  const count = await openCount(ctx, id);
  const hit = await scanCode(ctx, code);
  if (hit.item.itemType !== 'goods') throw new AppError('INVENTORY_ITEM_NOT_STOCKABLE', { item: hit.item.name });
  const added = new Decimal(hit.quantity).times(hit.unitFactor).toDecimalPlaces(4);
  await repo.addLines(ctx.client, ctx.companyId, id, [hit.item.id]);
  await assertRoom(ctx, id);
  await repo.addCounted(ctx.client, ctx.companyId, id, hit.item.id, added.toString());
  await repo.touch(ctx.client, ctx.companyId, id, ctx.actor.userId);
  const [line] = await linesOf(ctx, count, hit.item.id);
  return { line: line!, added: added.toString(), version: count.version + 1 };
}

/** Fixes the sheet and puts what differs into a draft stock adjustment. Items nobody counted are left alone. */
export async function finish(ctx: ModuleCtx, id: string, version: number): Promise<StockCountDetail> {
  const count = await openCount(ctx, id);
  assertRecordVersion(count.version, version);
  const lines = await linesOf(ctx, count);
  if (!lines.some((l) => l.counted !== null)) throw new AppError('INVENTORY_COUNT_NOTHING_COUNTED');
  const differ = lines.filter((l) => l.difference !== null && !new Decimal(l.difference).isZero());
  await repo.fixBook(ctx.client, ctx.companyId, id, lines.map((l) => ({ itemId: l.item.id, book: l.book })));
  const adjustmentId =
    differ.length === 0
      ? null
      : (
          await adjustments.createAdjustment(
            ctx,
            {
              date: count.date,
              narration: count.note,
              lines: differ.map((l) => {
                const by = new Decimal(l.difference!);
                return { itemId: l.item.id, godownId: count.godownId, direction: by.gt(0) ? 'in' : 'out', quantity: by.abs().toFixed(4), reason: 'physical_count', narration: l.note };
              }),
            },
            { valuesVisible: false },
          )
        ).adjustment.id;
  await repo.touch(ctx.client, ctx.companyId, id, ctx.actor.userId, { status: 'done', adjustmentId });
  await auditModule(ctx, AUDIT_ACTIONS.INVENTORY_STOCK_COUNT_FINISHED, 'stock_count', id, { date: count.date, godown: count.godownName, counted: count.counted, differences: differ.length });
  return get(ctx, id);
}

export async function discard(ctx: ModuleCtx, id: string, version: number): Promise<StockCountDetail> {
  const count = await openCount(ctx, id);
  assertRecordVersion(count.version, version);
  await repo.touch(ctx.client, ctx.companyId, id, ctx.actor.userId, { status: 'discarded', adjustmentId: null });
  await auditModule(ctx, AUDIT_ACTIONS.INVENTORY_STOCK_COUNT_DISCARDED, 'stock_count', id, { date: count.date, godown: count.godownName });
  return get(ctx, id);
}
