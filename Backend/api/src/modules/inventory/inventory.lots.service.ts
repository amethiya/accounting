import type {
  AssignLotsBody,
  LotChoices,
  LotChoicesQuery,
  LotDetail,
  LotListQuery,
  LotPick,
  LotPickView,
  LotStatus,
  LotSummary,
  LotUpdateBody,
  LotView,
  Paginated,
  WithoutLotList,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { today as todayOf } from './inventory.documents.repository.js';
import * as repo from './inventory.lots.repository.js';
import { assertPicks, isExpired, leftIn, putIn, resolveLots, stockKey, takeOut, withoutLot, type LotBook, type LotItem, type LotLine, type LotResult, type LotState } from './inventory.lots.rules.js';
import * as stockRepo from './inventory.repository.js';
import { getStockSource } from './inventory.sources.js';
import type { InventoryCtx } from './inventory.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { assertRecordVersion, found } from '../../common/module-kit.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as settingsService from '../settings/settings.service.js';

/**
 * Batches, expiry dates and serial numbers. The stock ledger calls `planLots` before it writes and `saveLots` after,
 * so every document that moves stock keeps its batches the same way; nothing else writes them except `assign`.
 * With the company feature `stock_batches` off, items are treated as untracked and nothing here has any effect.
 */
const FEATURE = 'stock_batches';
/** A batch counts as running out this many days before its date on the lists that do not ask for a number of days. */
const EXPIRING_DAYS = 90;

export const lotsEnabled = (ctx: InventoryCtx): Promise<boolean> => settingsService.isFeatureEnabled(ctx.client, ctx.companyId, FEATURE);

async function loadBook(ctx: InventoryCtx, itemIds: string[], codes: string[], lock: boolean): Promise<LotBook> {
  const items = await repo.trackedItems(ctx, itemIds);
  const ids = items.map((i) => i.id);
  const book: LotBook = { items: new Map<string, LotItem>(items.map((i) => [i.id, i])), lots: [], onHand: new Map() };
  if (ids.length === 0) return book;
  if (lock) await repo.lockItems(ctx, ids);
  const lots = new Map<string, LotState>();
  for (const r of await repo.lotsLeft(ctx, ids, codes.map((c) => c.trim().toLowerCase()))) {
    const lot = lots.get(r.id) ?? { id: r.id, itemId: r.itemId, code: r.code, expiryOn: r.expiryOn, left: new Map<string, Decimal>() };
    if (r.godownId) lot.left.set(r.godownId, new Decimal(r.quantity ?? 0));
    lots.set(r.id, lot);
  }
  book.lots = [...lots.values()];
  for (const r of await repo.onHand(ctx, ids)) book.onHand.set(stockKey(r.itemId, r.godownId), new Decimal(r.quantity));
  return book;
}

/** The lots of a document's lines, worked out but not saved. Null when the company does not use batches. */
export async function planLots(ctx: InventoryCtx, date: string, lines: readonly LotLine[], dryRun: boolean): Promise<LotResult | null> {
  if (!(await lotsEnabled(ctx))) return null;
  const codes = lines.flatMap((l) => (l.lots ?? []).map((p) => p.code));
  const book = await loadBook(ctx, [...new Set(lines.map((l) => l.itemId))], codes, !dryRun);
  if (book.items.size === 0 && codes.length === 0) return null;
  return resolveLots(book, date, lines);
}

/** Saves new lots, and the entries that tie them to the stock movements just written (`movementIds` in line order). */
export async function saveLots(ctx: InventoryCtx, plan: LotResult, lines: readonly LotLine[], movementIds: readonly string[]): Promise<void> {
  await saveEntries(
    ctx,
    plan.entries.map((e) => ({ lot: e.lot, godownId: lines[e.lineIndex]!.godownId, movementId: movementIds[e.lineIndex]!, direction: e.direction, quantity: e.quantity })),
  );
}

async function saveEntries(ctx: InventoryCtx, entries: Array<{ lot: LotState; godownId: string; movementId: string | null; direction: 'in' | 'out'; quantity: Decimal }>): Promise<void> {
  const lots = [...new Set(entries.map((e) => e.lot))];
  const fresh = lots.filter((l) => l.id === null);
  const ids = await repo.insertLots(ctx, fresh, ctx.actor.userId);
  fresh.forEach((lot, i) => (lot.id = ids[i]!));
  for (const lot of lots) if (lot.expiryAdded && lot.expiryOn) await repo.setMissingExpiry(ctx, lot.id!, lot.expiryOn);
  await repo.insertEntries(
    ctx,
    entries.map((e) => ({ lotId: e.lot.id!, itemId: e.lot.itemId, godownId: e.godownId, movementId: e.movementId, direction: e.direction, quantity: e.quantity.toFixed(4) })),
    ctx.actor.userId,
  );
}

/**
 * The checks every save runs, a draft's included: is the item tracked at all, and do the picks add up. Whether the
 * batch is in stock is checked when the document is posted. Returns the picks as they are stored on the line.
 */
export async function cleanLots(ctx: InventoryCtx, lines: ReadonlyArray<{ itemId: string; quantity: string | null; lots?: readonly LotPick[] | null | undefined }>): Promise<LotPickView[][]> {
  const typed = lines.some((l) => (l.lots?.length ?? 0) > 0);
  if (!typed || !(await lotsEnabled(ctx))) return lines.map(() => []);
  const items = new Map((await mastersService.getStockItems(ctx.client, ctx.companyId, lines.map((l) => l.itemId))).map((i) => [i.id, i]));
  return lines.map((l) => {
    const picks = l.lots ?? [];
    const item = items.get(l.itemId);
    if (picks.length === 0 || !item) return [];
    if (item.tracking === 'none') throw new AppError('INVENTORY_LOT_NOT_TRACKED', { item: item.name });
    assertPicks({ ...item, tracking: item.tracking }, picks, new Decimal(l.quantity ?? 0));
    return picks.map((p) => ({ code: p.code.trim(), expiryOn: p.expiryOn ?? null, quantity: new Decimal(p.quantity).toFixed(4) }));
  });
}

/** The batch or serial numbers of goods just made. A batch nobody named takes the number of the order that made it. */
export async function lotsOfMade(ctx: InventoryCtx, made: { itemId: string; quantity: string; lots?: readonly LotPick[] | undefined }, orderCode: string): Promise<LotPickView[]> {
  const [lots = []] = await cleanLots(ctx, [made]);
  if (lots.length > 0 || !(await lotsEnabled(ctx))) return lots;
  const [item] = await mastersService.getStockItems(ctx.client, ctx.companyId, [made.itemId]);
  return item?.tracking === 'batch' && !item.tracksExpiry ? [{ code: orderCode, expiryOn: null, quantity: made.quantity }] : [];
}

// ------------------------------------------------------------------ screens

const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

function viewOf(r: repo.LotRecord, today: string, days: number): LotView {
  const daysLeft = r.expiryOn ? daysBetween(today, r.expiryOn) : null;
  let status: LotStatus = 'ok';
  if (daysLeft !== null && daysLeft < 0) status = 'expired';
  else if (daysLeft !== null && daysLeft <= days) status = 'expiring';
  return {
    id: r.id,
    code: r.code,
    item: { id: r.itemId, name: r.itemName, code: r.itemCode, unit: r.unit, tracking: r.tracking },
    madeOn: r.madeOn,
    expiryOn: r.expiryOn,
    daysLeft,
    status,
    quantity: r.quantity,
  };
}

export async function listLots(ctx: InventoryCtx, query: LotListQuery): Promise<Paginated<LotView>> {
  const today = await todayOf(ctx.client);
  const page = await repo.listLots(ctx, query, today);
  return { ...page, data: page.data.map((r) => viewOf(r, today, query.days)) };
}

export async function lotSummary(ctx: InventoryCtx, days: number): Promise<LotSummary> {
  const counts = (await repo.countLots(ctx, await todayOf(ctx.client), days))!;
  return { ...counts, withoutLot: (await repo.withoutLots(ctx)).length };
}

export async function lotDetail(ctx: InventoryCtx, id: string): Promise<LotDetail> {
  const today = await todayOf(ctx.client);
  const row = found(await repo.findLot(ctx, id));
  const history = await repo.lotHistory(ctx, id);

  // Document numbers and customer or supplier names: one lookup per kind of document.
  const idsByType = new Map<string, Set<string>>();
  for (const h of history) if (h.sourceType && h.sourceId) idsByType.set(h.sourceType, (idsByType.get(h.sourceType) ?? new Set()).add(h.sourceId));
  const numbers = new Map<string, string>();
  const parties = new Map<string, string>();
  for (const [type, ids] of idsByType) {
    const source = getStockSource(type);
    for (const [docId, n] of (await source?.documentNumbers?.(ctx.client, ctx.companyId, [...ids])) ?? []) numbers.set(docId, n);
    for (const [docId, name] of (await source?.partyNames?.(ctx.client, ctx.companyId, [...ids])) ?? []) parties.set(docId, name);
  }
  return {
    ...viewOf(row, today, EXPIRING_DAYS),
    version: row.version,
    note: row.note,
    godowns: (await repo.lotByGodown(ctx, id)).map((g) => ({ godown: { id: g.godownId, name: g.godownName }, quantity: g.quantity })),
    history: history.map((h) => ({
      date: h.date,
      direction: h.direction,
      quantity: h.quantity,
      godown: { id: h.godownId, name: h.godownName },
      kind: h.kind,
      source: h.sourceType && h.sourceId ? { type: h.sourceType, id: h.sourceId, number: numbers.get(h.sourceId) ?? null, party: parties.get(h.sourceId) ?? null } : null,
      undone: h.undone,
    })),
  };
}

const audit = (ctx: InventoryCtx, action: 'INVENTORY_LOT_UPDATED' | 'INVENTORY_LOTS_ASSIGNED', type: 'stock_lot' | 'item', id: string, summary: Record<string, unknown>) =>
  recordOn(ctx.client, { action: AUDIT_ACTIONS[action], scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: type, entityId: id, summary }, ctx.actor);

export async function updateLot(ctx: InventoryCtx, id: string, body: LotUpdateBody): Promise<LotDetail> {
  const before = found(await repo.findLot(ctx, id));
  await repo.lockItems(ctx, [before.itemId]);
  assertRecordVersion(before.version, body.version);
  const [item] = await repo.trackedItems(ctx, [before.itemId]);
  if (item?.tracksExpiry && !body.expiryOn) throw new AppError('INVENTORY_LOT_EXPIRY_REQUIRED', { item: item.name, lot: body.code });
  if (body.madeOn && body.expiryOn && body.madeOn > body.expiryOn) throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { expiryOn: [{ code: 'DATE_RANGE_INVALID' }] } });
  try {
    await repo.updateLot(ctx, id, body, ctx.actor.userId);
  } catch (error) {
    if ((error as { code?: string }).code === '23505') throw new AppError('INVENTORY_LOT_CODE_TAKEN', { lot: body.code });
    throw error;
  }
  await audit(ctx, 'INVENTORY_LOT_UPDATED', 'stock_lot', id, { item: before.itemName, code: body.code, previousCode: before.code, expiryOn: body.expiryOn, previousExpiryOn: before.expiryOn });
  return lotDetail(ctx, id);
}

export async function lotChoices(ctx: InventoryCtx, query: LotChoicesQuery): Promise<LotChoices> {
  const book = (await lotsEnabled(ctx)) ? await loadBook(ctx, [query.itemId], [], false) : null;
  const item = book?.items.get(query.itemId);
  if (!book || !item) return { tracking: 'none', tracksExpiry: false, lots: [], withoutLot: '0.0000' };
  const today = await todayOf(ctx.client);
  const stores = query.godownId ? [query.godownId] : [...new Set([...book.onHand.keys()].map((k) => k.split('|')[1]!))];
  const total = (of: (godownId: string) => Decimal): Decimal => stores.reduce((sum, g) => sum.plus(of(g)), new Decimal(0));
  return {
    tracking: item.tracking,
    tracksExpiry: item.tracksExpiry,
    lots: book.lots
      .map((lot) => ({ code: lot.code, expiryOn: lot.expiryOn, quantity: total((g) => leftIn(lot, g)), expired: isExpired(lot, today) }))
      .filter((l) => l.quantity.gt(0))
      .sort((a, b) => (a.expiryOn ?? '9999').localeCompare(b.expiryOn ?? '9999') || a.code.localeCompare(b.code, 'en', { numeric: true }))
      .map((l) => ({ ...l, quantity: l.quantity.toFixed(4) })),
    withoutLot: total((g) => withoutLot(book, item.id, g)).toFixed(4),
  };
}

export async function withoutLotList(ctx: InventoryCtx): Promise<WithoutLotList> {
  const rows = await repo.withoutLots(ctx);
  return {
    rows: rows.map((r) => ({
      item: { id: r.itemId, name: r.itemName, code: r.itemCode, unit: r.unit, tracking: r.tracking },
      godown: { id: r.godownId, name: r.godownName },
      quantity: r.quantity,
    })),
  };
}

/** Names the batches of stock already held, or takes a batch back off. No stock moves and no value changes. */
export async function assignLots(ctx: InventoryCtx, body: AssignLotsBody): Promise<LotChoices> {
  const [godown] = await stockRepo.findGodownsByIds(ctx.client, ctx.companyId, [body.godownId]);
  if (!godown) throw new AppError('INVENTORY_GODOWN_NOT_FOUND');
  const book = await loadBook(ctx, [body.itemId], body.lots.map((p) => p.code), true);
  const item = book.items.get(body.itemId);
  if (!item) {
    const row = await mastersService.getItem(ctx.client, ctx.companyId, body.itemId);
    throw new AppError('INVENTORY_LOT_NOT_TRACKED', { item: row.name });
  }
  const sum = body.lots.reduce((s, p) => s.plus(p.quantity), new Decimal(0));
  assertPicks(item, body.lots, sum);
  if (body.direction === 'in') {
    const free = Decimal.max(withoutLot(book, item.id, body.godownId), 0);
    if (sum.gt(free)) throw new AppError('INVENTORY_LOT_ASSIGN_TOO_MUCH', { item: item.name, available: free.toString() });
  }
  const moved = body.direction === 'in' ? putIn(book, item, body.godownId, body.lots) : takeOut(book, item, body.godownId, body.lots, { refuseExpiredOn: null });
  await saveEntries(ctx, moved.map((m) => ({ ...m, godownId: body.godownId, movementId: null, direction: body.direction })));
  await audit(ctx, 'INVENTORY_LOTS_ASSIGNED', 'item', item.id, { item: item.name, godown: godown.name, direction: body.direction, lots: body.lots.length, quantity: sum.toString() });
  return lotChoices(ctx, { itemId: item.id, godownId: body.godownId });
}
