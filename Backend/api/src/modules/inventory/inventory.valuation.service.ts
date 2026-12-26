import { KIND_META, type ItemValuationMethods, type StockDirection, type StockMovementKind, type ValuationMethod } from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './inventory.repository.js';
import type { InventoryCtx } from './inventory.types.js';
import { type ReplayRow, type StreamRow, ValuationReplay } from './inventory.valuation.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { addDays, financialYearOf } from '../accounting/accounting.rules.js';
import * as accountingService from '../accounting/accounting.service.js';
import { recordOn } from '../audit/audit.service.js';

/**
 * T-1202 D2, D3, D7, D8: valuation on read. Outflow cost is never stored; every
 * answer replays the item's live movements in `(movement_date, seq)` order from the
 * virtual opening (T-1201 D7) with the method in force for each date. Company-wide
 * per item: transfers are skipped by the replay (D3).
 *
 * The money-visibility rule (T-1201 D14) is applied by the controller, not here.
 * Everything runs in the caller's transaction through `ctx.client`.
 */

const PAGE_SIZE = 5000;
const DEFAULT_METHOD: ValuationMethod = 'weighted_average';
const VALUED_KINDS = (Object.keys(KIND_META) as StockMovementKind[]).filter((k) => KIND_META[k].valued);
const OPENING_ID = 'opening';

// ------------------------------------------------------------------ methods (D6, D7)

export interface ValuationMethodEntry {
  financialYearId: string;
  label: string;
  startDate: string;
  endDate: string;
  /** The method in force for this year (explicit row, else the previous year's, else weighted average). */
  method: ValuationMethod;
  /** Whether this year has its own row. */
  explicit: boolean;
  setBy: string | null;
  setAt: string | null;
}

interface MethodResolver {
  startMonth: number;
  methodAt: (date: string) => ValuationMethod;
  /** Start date of the first explicit-method year after `startDate`, or null. */
  nextExplicitStart: (startDate: string) => string | null;
}

async function loadMethodResolver(ctx: InventoryCtx): Promise<MethodResolver> {
  const startMonth = await accountingService.getFyStartMonth(ctx);
  const explicit = await repo.listValuationMethodRows(ctx.client, ctx.companyId); // oldest first
  const methodAt = (date: string): ValuationMethod => {
    const fyStart = financialYearOf(date, startMonth).startDate;
    let found: ValuationMethod = DEFAULT_METHOD;
    for (const row of explicit) {
      if (row.startDate > fyStart) break;
      found = row.method;
    }
    return found;
  };
  const nextExplicitStart = (startDate: string): string | null => explicit.find((r) => r.startDate > startDate)?.startDate ?? null;
  return { startMonth, methodAt, nextExplicitStart };
}

/** T-1203: the valuation method in force on `date` (explicit year row, else inherited, else weighted average), of one item when given. */
export async function methodInForce(ctx: InventoryCtx, date: string, itemId?: string): Promise<ValuationMethod> {
  const resolver = await loadMethodResolver(ctx);
  if (!itemId) return resolver.methodAt(date);
  return (await loadItemMethods(ctx, resolver, itemId)).methodAt(itemId, date);
}

// ------------------------------------------------------------------ T-6606: a method for one item

interface ItemMethods {
  /** The item's own method on a date, or null while it follows the company. */
  ownAt: (itemId: string, date: string) => ValuationMethod | null;
  methodAt: (itemId: string, date: string) => ValuationMethod;
  rows: Map<string, repo.ItemValuationMethodRow[]>;
}

async function loadItemMethods(ctx: InventoryCtx, company: MethodResolver, itemId: string | null): Promise<ItemMethods> {
  const rows = new Map<string, repo.ItemValuationMethodRow[]>();
  for (const r of await repo.listItemValuationMethodRows(ctx.client, ctx.companyId, itemId)) rows.set(r.itemId, [...(rows.get(r.itemId) ?? []), r]);
  const ownAt = (id: string, date: string): ValuationMethod | null => {
    const own = rows.get(id);
    if (!own) return null;
    const fyStart = financialYearOf(date, company.startMonth).startDate;
    return own.filter((r) => r.startDate <= fyStart).at(-1)?.method ?? null;
  };
  return { ownAt, methodAt: (id, date) => ownAt(id, date) ?? company.methodAt(date), rows };
}

/** Items valued by a method of their own on `date`. */
export async function ownMethodsAt(ctx: InventoryCtx, date: string): Promise<Map<string, ValuationMethod>> {
  const items = await loadItemMethods(ctx, await loadMethodResolver(ctx), null);
  return new Map([...items.rows.keys()].flatMap((id) => (items.ownAt(id, date) ? [[id, items.ownAt(id, date)!] as const] : [])));
}

export type ItemMethodYear = ItemValuationMethods['years'][number];

export async function itemValuationMethods(ctx: InventoryCtx, itemId: string): Promise<ItemMethodYear[]> {
  const company = await loadMethodResolver(ctx);
  const items = await loadItemMethods(ctx, company, itemId);
  const settings = await accountingService.getSettings(ctx);
  const years: ItemMethodYear[] = [];
  for (const fy of await accountingService.listFinancialYears(ctx)) {
    // A choice lasts until the item's next one, so the goods moved in any of those years count.
    const until = items.rows.get(itemId)?.find((r) => r.startDate > fy.startDate)?.startDate ?? null;
    const lockedReason = (await repo.existsLiveMovementInRange(ctx.client, ctx.companyId, VALUED_KINDS, fy.startDate, until, itemId))
      ? ('has_movements' as const)
      : settings.lockedThrough !== null && settings.lockedThrough >= fy.startDate
        ? ('period_locked' as const)
        : null;
    years.push({
      financialYearId: fy.id,
      label: fy.label,
      method: items.methodAt(itemId, fy.startDate),
      own: items.ownAt(itemId, fy.startDate),
      companyMethod: company.methodAt(fy.startDate),
      changeable: lockedReason === null,
      lockedReason,
    });
  }
  return years;
}

/** Same lock as the company's method. `null` = follow the company from this year on. */
export async function setItemValuationMethod(ctx: InventoryCtx, item: { id: string; name: string }, financialYearId: string, method: ValuationMethod | null): Promise<void> {
  const year = (await itemValuationMethods(ctx, item.id)).find((y) => y.financialYearId === financialYearId);
  if (!year) throw new AppError('NUMBERING_FY_NOT_FOUND');
  if (year.own === method) return;
  if (year.lockedReason) throw new AppError('INVENTORY_METHOD_LOCKED', { reason: year.lockedReason });
  await repo.upsertItemValuationMethod(ctx.client, ctx.companyId, { itemId: item.id, financialYearId, method, userId: ctx.actor.userId });
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.INVENTORY_ITEM_VALUATION_METHOD_SET,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'item',
      entityId: item.id,
      summary: { name: item.name, label: year.label, from: year.own ?? 'company', to: method ?? 'company' },
    },
    { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId },
  );
}

export async function listValuationMethods(ctx: InventoryCtx): Promise<ValuationMethodEntry[]> {
  const resolver = await loadMethodResolver(ctx);
  const explicit = new Map((await repo.listValuationMethodRows(ctx.client, ctx.companyId)).map((r) => [r.financialYearId, r]));
  const years = await accountingService.listFinancialYears(ctx);
  return years.map((fy) => {
    const row = explicit.get(fy.id);
    return {
      financialYearId: fy.id,
      label: fy.label,
      startDate: fy.startDate,
      endDate: fy.endDate,
      method: row?.method ?? resolver.methodAt(fy.startDate),
      explicit: row !== undefined,
      setBy: row?.setBy ?? null,
      setAt: row?.setAt ?? null,
    };
  });
}

/**
 * D7: allowed only while no live valued movement is dated in the year (or in the
 * following years that would inherit this method, until the next explicit row), and
 * the year does not start inside the locked period. A no-op when the year already
 * has this explicit method.
 */
export async function setValuationMethod(ctx: InventoryCtx, financialYearId: string, method: ValuationMethod): Promise<ValuationMethodEntry> {
  const years = await accountingService.listFinancialYears(ctx);
  const fy = years.find((y) => y.id === financialYearId);
  if (!fy) {
    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { financialYearId: [{ code: 'NOT_FOUND' }] } });
  }
  const resolver = await loadMethodResolver(ctx);
  const rows = await repo.listValuationMethodRows(ctx.client, ctx.companyId);
  const existing = rows.find((r) => r.financialYearId === fy.id) ?? null;
  const effectiveBefore = existing?.method ?? resolver.methodAt(fy.startDate);

  if (existing?.method !== method) {
    // Only a change of the method in force can rewrite a year's values; restating the inherited one cannot.
    if (method !== effectiveBefore) {
      const until = resolver.nextExplicitStart(fy.startDate);
      if (await repo.existsLiveMovementInRange(ctx.client, ctx.companyId, VALUED_KINDS, fy.startDate, until)) {
        throw new AppError('INVENTORY_METHOD_LOCKED', { reason: 'has_movements' });
      }
      const settings = await accountingService.getSettings(ctx);
      if (settings.lockedThrough !== null && settings.lockedThrough >= fy.startDate) {
        throw new AppError('INVENTORY_METHOD_LOCKED', { reason: 'period_locked' });
      }
    }
    await repo.upsertValuationMethod(ctx.client, ctx.companyId, fy.id, method, ctx.actor.userId);
    await recordOn(
      ctx.client,
      {
        action: AUDIT_ACTIONS.INVENTORY_VALUATION_METHOD_SET,
        scopeType: 'company',
        scopeId: ctx.companyId,
        companyId: ctx.companyId,
        entityType: 'financial_year',
        entityId: fy.id,
        summary: { label: fy.label, from: effectiveBefore, to: method, hadExplicitRow: existing !== null },
      },
      { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId },
    );
  }
  const entry = (await listValuationMethods(ctx)).find((e) => e.financialYearId === fy.id);
  if (!entry) throw new Error('setValuationMethod: financial year vanished.');
  return entry;
}

// ------------------------------------------------------------------ the replay driver (D2)

interface DriverStreamRow extends StreamRow {
  godownId: string;
  kind: StockMovementKind | null;
  sourceModule: string | null;
  sourceType: string | null;
  sourceId: string | null;
}

interface Driver {
  methodAt: (itemId: string, date: string) => ValuationMethod;
  booksStartDate: string;
  defaultGodownId: string | null;
}

async function makeDriver(ctx: InventoryCtx): Promise<Driver> {
  const resolver = await loadMethodResolver(ctx);
  const settings = await accountingService.getSettings(ctx);
  const defaultGodown = await repo.findDefaultGodown(ctx.client, ctx.companyId);
  const items = await loadItemMethods(ctx, resolver, null);
  return { methodAt: items.methodAt, booksStartDate: settings.booksStartDate, defaultGodownId: defaultGodown?.id ?? null };
}

function openingRow(driver: Driver, o: repo.GoodsItemOpening): DriverStreamRow | null {
  if (new Decimal(o.openingStock).isZero()) return null;
  return {
    id: OPENING_ID,
    date: driver.booksStartDate,
    seq: '-1',
    direction: 'in',
    valued: true,
    quantity: o.openingStock,
    unitCost: o.openingStockRate,
    isOpening: true,
    godownId: driver.defaultGodownId ?? '',
    kind: null,
    sourceModule: null,
    sourceType: null,
    sourceId: null,
  };
}

interface ItemHandle {
  itemId: string;
  replay: ValuationReplay;
}

type RowHandler = (item: ItemHandle, row: ReplayRow, source: DriverStreamRow) => void;

/**
 * Replays every requested goods item up to `asOf`, feeding rows to `onRow` as they are
 * produced. One cursor-paged SQL stream (5,000 rows per fetch) ordered by item then
 * `(movement_date, seq)`; the replay runs per item in Node. Items with no movements are
 * still returned (opening only). Returns the replay per item.
 */
async function replayItems(
  ctx: InventoryCtx,
  driver: Driver,
  q: { itemIds: string[] | null; asOf: string },
  onRow?: RowHandler,
): Promise<Map<string, ValuationReplay>> {
  const openings = new Map((await repo.listGoodsItemOpenings(ctx.client, ctx.companyId, q.itemIds)).map((o) => [o.itemId, o]));
  const replays = new Map<string, ValuationReplay>();
  const handles = new Map<string, ItemHandle>();
  const handleOf = (itemId: string): ItemHandle | null => {
    let h = handles.get(itemId);
    if (!h) {
      if (!openings.has(itemId)) return null; // a movement of a non-goods item cannot exist; ignore defensively
      const replay = new ValuationReplay({ methodAt: (date) => driver.methodAt(itemId, date) });
      h = { itemId, replay };
      handles.set(itemId, h);
      replays.set(itemId, replay);
      const open = q.asOf >= driver.booksStartDate ? openingRow(driver, openings.get(itemId)!) : null;
      if (open) {
        const applied = replay.apply(open); // applied unconditionally: an optional call would skip evaluating its arguments
        onRow?.(h, applied, open);
      }
    }
    return h;
  };

  let after: repo.StreamCursor | null = null;
  for (;;) {
    const page = await repo.pageMovementStream(ctx.client, { companyId: ctx.companyId, itemIds: q.itemIds, asOf: q.asOf, after, limit: PAGE_SIZE });
    for (const m of page) {
      const h = handleOf(m.itemId);
      if (!h) continue;
      const row: DriverStreamRow = {
        id: m.id,
        date: m.date,
        seq: m.seq,
        direction: m.direction,
        valued: KIND_META[m.kind].valued,
        quantity: m.quantity,
        unitCost: m.unitCost,
        godownId: m.godownId,
        kind: m.kind,
        sourceModule: m.sourceModule,
        sourceType: m.sourceType,
        sourceId: m.sourceId,
      };
      const applied = h.replay.apply(row);
      onRow?.(h, applied, row);
    }
    if (page.length < PAGE_SIZE) break;
    const last = page[page.length - 1]!;
    after = { itemId: last.itemId, date: last.date, seq: last.seq };
  }
  // Items without any movement still answer (opening only, or zero).
  for (const id of openings.keys()) handleOf(id);
  return replays;
}

const signed = (direction: StockDirection, quantity: string): Decimal => (direction === 'in' ? new Decimal(quantity) : new Decimal(quantity).negated());

// ------------------------------------------------------------------ valuationAsOf (D8)

export interface ValuationRow {
  itemId: string;
  /** 4 dp. Company-wide, or the godown's quantity when `godownId` is given. May be negative. */
  quantity: string;
  /** 4 dp. The company unit cost at the date (D3). */
  unitCost: string;
  /** 2 dp. */
  value: string;
  costMissing: boolean;
}

export interface ValuationResult {
  rows: ValuationRow[];
  /** 2 dp: the sum of the rows' values. */
  totalValue: string;
}

export async function valuationAsOf(
  ctx: InventoryCtx,
  query: { asOf: string; itemIds?: string[]; godownId?: string },
): Promise<ValuationResult> {
  const driver = await makeDriver(ctx);
  const godownQty = new Map<string, Decimal>();
  const onRow: RowHandler | undefined = query.godownId
    ? (item, _row, source) => {
        if (source.godownId !== query.godownId) return;
        godownQty.set(item.itemId, (godownQty.get(item.itemId) ?? new Decimal(0)).plus(signed(source.direction, source.quantity)));
      }
    : undefined;
  const replays = await replayItems(ctx, driver, { itemIds: query.itemIds ?? null, asOf: query.asOf }, onRow);

  let total = new Decimal(0);
  const rows: ValuationRow[] = [];
  for (const [itemId, replay] of replays) {
    const state = replay.state();
    let quantity = state.quantity;
    let value = state.value;
    if (query.godownId) {
      const q = godownQty.get(itemId) ?? new Decimal(0);
      quantity = q.toFixed(4);
      value = replay.valueAt(quantity);
    }
    total = total.plus(value);
    rows.push({ itemId, quantity, unitCost: state.unitCost, value, costMissing: state.costMissing });
  }
  return { rows, totalValue: total.toFixed(2) };
}

// ------------------------------------------------------------------ itemLedger (D8)

export interface LedgerSnapshot {
  quantity: string;
  unitCost: string;
  value: string;
}

export interface LedgerRow {
  /** `null` for the virtual opening row. */
  movementId: string | null;
  date: string;
  isOpening: boolean;
  kind: StockMovementKind | null;
  direction: StockDirection;
  godownId: string;
  sourceModule: string | null;
  sourceType: string | null;
  sourceId: string | null;
  /** Unsigned movement quantity, 4 dp. */
  quantity: string;
  unitCost: string;
  inValue: string;
  outValue: string;
  /** Running quantity after the row (the godown's when filtered), 4 dp. */
  balanceQuantity: string;
  /** Running value after the row (D3: valued at the company unit cost when filtered), 2 dp. */
  balanceValue: string;
  costMissing: boolean;
}

export interface ItemLedgerResult {
  opening: LedgerSnapshot;
  rows: LedgerRow[];
  closing: LedgerSnapshot & { costMissing: boolean };
}

export async function itemLedger(
  ctx: InventoryCtx,
  query: { itemId: string; from: string; to: string; godownId?: string },
): Promise<ItemLedgerResult> {
  if (query.from > query.to) throw new Error('itemLedger: from is after to.');
  const driver = await makeDriver(ctx);
  const godownId = query.godownId ?? null;

  let gQty = new Decimal(0);
  let opening: LedgerSnapshot = { quantity: '0.0000', unitCost: '0.0000', value: '0.00' };
  let closing: LedgerSnapshot & { costMissing: boolean } = { ...opening, costMissing: false };
  const rows: LedgerRow[] = [];

  const snapshot = (item: ItemHandle, row: ReplayRow): LedgerSnapshot =>
    godownId
      ? { quantity: gQty.toFixed(4), unitCost: row.companyUnitCost, value: item.replay.valueAt(gQty.toFixed(4)) }
      : { quantity: row.balanceQty, unitCost: row.companyUnitCost, value: row.balanceValue };

  const replays = await replayItems(ctx, driver, { itemIds: [query.itemId], asOf: query.to }, (item, row, source) => {
    const inGodown = godownId === null || source.godownId === godownId;
    if (godownId !== null && inGodown) gQty = gQty.plus(signed(source.direction, source.quantity));
    const snap = snapshot(item, row);
    if (source.date < query.from) {
      opening = snap;
    } else if (inGodown) {
      const q = new Decimal(source.quantity);
      rows.push({
        movementId: source.id === OPENING_ID ? null : source.id,
        date: source.date,
        isOpening: row.isOpening,
        kind: source.kind,
        direction: source.direction,
        godownId: source.godownId,
        sourceModule: source.sourceModule,
        sourceType: source.sourceType,
        sourceId: source.sourceId,
        quantity: q.toFixed(4),
        unitCost: row.unitCost,
        // D8: with a godown filter the value columns are the godown rows at the company unit cost.
        inValue: godownId && source.direction === 'in' ? item.replay.valueAt(q.toFixed(4)) : row.inValue,
        outValue: godownId && source.direction === 'out' ? item.replay.valueAt(q.toFixed(4)) : row.outValue,
        balanceQuantity: snap.quantity,
        balanceValue: snap.value,
        costMissing: row.costMissing,
      });
    }
    closing = { ...snap, costMissing: false };
  });

  const replay = replays.get(query.itemId);
  if (!replay) throw new AppError('INVENTORY_ITEM_NOT_STOCKABLE');
  closing = { ...closing, costMissing: replay.state().costMissing };
  return { opening, rows, closing };
}

// ------------------------------------------------------------------ T-1704: periodic stock figures (D2)

export interface StockFigureResult {
  /** 2 dp. */
  value: string;
  costMissingCount: number;
}

/**
 * T-1704 D2: the closing stock value at the end of `date` (the whole-company valuation as of that day) and the
 * number of items whose value rests on a missing cost (Q-INV-10 A).
 */
export async function closingStockValue(ctx: InventoryCtx, date: string): Promise<StockFigureResult> {
  const result = await valuationAsOf(ctx, { asOf: date });
  return { value: result.totalValue, costMissingCount: result.rows.filter((r) => r.costMissing).length };
}

/** S0: the virtual opening at the books start date, Σ opening quantity x opening rate (T-1201 D7), rounded per item. */
async function booksStartStock(ctx: InventoryCtx): Promise<StockFigureResult> {
  const openings = await repo.listGoodsItemOpenings(ctx.client, ctx.companyId, null);
  let total = new Decimal(0);
  let missing = 0;
  for (const o of openings) {
    const qty = new Decimal(o.openingStock);
    if (qty.isZero()) continue;
    const rate = new Decimal(o.openingStockRate);
    if (rate.isZero()) missing += 1;
    total = total.plus(qty.times(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP));
  }
  return { value: total.toFixed(2), costMissingCount: missing };
}

/**
 * T-1704 D2: opening stock of a period starting on `date`: S0 when `date` is on or before the books start,
 * else the closing stock of the day before, so each financial year opens with the previous year's closing stock.
 */
export async function openingStockValue(ctx: InventoryCtx, date: string): Promise<StockFigureResult> {
  const settings = await accountingService.getSettings(ctx);
  if (date <= settings.booksStartDate) return booksStartStock(ctx);
  return closingStockValue(ctx, addDays(date, -1));
}
