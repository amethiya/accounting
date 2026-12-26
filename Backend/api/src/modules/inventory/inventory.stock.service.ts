import {
  KIND_META,
  type InventorySummaryResponse,
  type ItemLedgerQuery,
  type ItemLedgerResponse,
  type ItemLedgerRow,
  type ItemValuationMethods,
  type LowStockQuery,
  type LowStockResponse,
  type SetItemValuationMethodBody,
  type SetValuationMethodBody,
  type StockByGodownQuery,
  type StockByGodownResponse,
  type StockMovementKind,
  type StockRow,
  type StockSummaryQuery,
  type StockSummaryResponse,
  type StockSpeedQuery,
  type StockSpeedResponse,
  type StockValuationQuery,
  type StockValuationResponse,
  type ValuationMethodsResponse,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as godownRepo from './inventory.godowns.repository.js';
import { quantityOnHand } from './inventory.ledger.js';
import * as repo from './inventory.repository.js';
import { getStockSource } from './inventory.sources.js';
import { speedOf } from './inventory.speed.js';
import type { InventoryCtx } from './inventory.types.js';
import {
  itemLedger,
  itemValuationMethods,
  listValuationMethods,
  methodInForce,
  ownMethodsAt,
  setItemValuationMethod,
  setValuationMethod,
  valuationAsOf,
} from './inventory.valuation.service.js';
import { AppError } from '../../common/errors.js';
import { daysBetween } from '../../common/module-kit.js';
import { addDays, financialYearOf } from '../accounting/accounting.rules.js';
import * as accountingService from '../accounting/accounting.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as settingsService from '../settings/settings.service.js';

/**
 * T-1203: the stock reads (summary, by-godown, item ledger, nav summary) and the valuation-method
 * screens. Quantities always come from the stock ledger; the valuation replay runs only when the
 * caller may see values (T-1203 D2, the controller decides `valuesVisible`). Nothing here writes
 * the ledger or posts a voucher.
 */

const VALUED_KINDS = (Object.keys(KIND_META) as StockMovementKind[]).filter((k) => KIND_META[k].valued);

const qty4 = (v: Decimal.Value): string => new Decimal(v).toFixed(4);
const show = (visible: boolean, v: string): string | null => (visible ? v : null);

async function requireGodownExists(ctx: InventoryCtx, godownId: string | undefined): Promise<void> {
  if (!godownId) return;
  if (!(await godownRepo.findGodown(ctx.client, ctx.companyId, godownId))) throw new AppError('INVENTORY_GODOWN_NOT_FOUND');
}

/** Items below their reorder level; an inactive item is never "low" (nothing to reorder). */
const isLow = (item: { reorderLevel: string; status: string }, quantity: Decimal.Value): boolean => {
  const level = new Decimal(item.reorderLevel);
  return item.status === 'active' && level.gt(0) && new Decimal(quantity).lte(level);
};

/** Items holding more than the most the company wants to keep. */
const isOver = (item: { maxStock: string }, quantity: Decimal.Value): boolean => new Decimal(item.maxStock).gt(0) && new Decimal(quantity).gt(item.maxStock);

// ----------------------------------------------------------------- stock summary (#7)

export async function stockSummary(ctx: InventoryCtx, query: StockSummaryQuery, valuesVisible: boolean): Promise<StockSummaryResponse> {
  if (query.sort === 'value' && !valuesVisible) {
    throw new AppError('REQUEST_SORT_FIELD_INVALID', { field: 'value', allowed: 'name, code, quantity' }, { fieldIssues: { sort: [{ code: 'OPTION_INVALID' }] } });
  }
  const { date: asOf } = await accountingService.resolveReadDate(ctx, query.asOf);
  await requireGodownExists(ctx, query.godownId);

  const wanted = query.itemIds ? new Set(query.itemIds) : null;
  const catalogue = (await mastersService.listGoodsForStock(ctx.client, ctx.companyId, query.search)).filter(
    (i) => (!wanted || wanted.has(i.id)) && (!query.groupId || i.groupId === query.groupId) && (!query.categoryId || i.categoryId === query.categoryId),
  );
  const itemIds = wanted ? [...wanted] : undefined;

  // Per-item quantity in scope (and value + cost when visible).
  const quantity = new Map<string, string>();
  const unitCost = new Map<string, string>();
  const value = new Map<string, string>();
  const costMissing = new Map<string, boolean>();
  if (valuesVisible) {
    const valuation = await valuationAsOf(ctx, { asOf, ...(itemIds ? { itemIds } : {}), ...(query.godownId ? { godownId: query.godownId } : {}) });
    for (const r of valuation.rows) {
      quantity.set(r.itemId, r.quantity);
      unitCost.set(r.itemId, r.unitCost);
      value.set(r.itemId, r.value);
      costMissing.set(r.itemId, r.costMissing);
    }
  } else {
    const rows = await quantityOnHand(ctx, { asOf, ...(itemIds ? { itemIds } : {}), ...(query.godownId ? { godownId: query.godownId } : {}) });
    for (const r of rows) quantity.set(r.itemId, r.quantity);
  }
  // The low-stock test is against the company-wide quantity (D5), whatever godown is being viewed.
  let companyQty = quantity;
  if (query.godownId) {
    companyQty = new Map((await quantityOnHand(ctx, { asOf, ...(itemIds ? { itemIds } : {}) })).map((r) => [r.itemId, r.quantity]));
  }

  interface Candidate {
    item: (typeof catalogue)[number];
    row: StockRow;
  }
  const candidates: Candidate[] = [];
  for (const item of catalogue) {
    const q = quantity.get(item.id) ?? '0.0000';
    // D4: inactive items appear only while they hold stock at `asOf`.
    if (item.status === 'inactive' && new Decimal(q).isZero()) continue;
    const below = isLow(item, companyQty.get(item.id) ?? '0');
    const over = isOver(item, companyQty.get(item.id) ?? '0');
    if (query.lowOnly && !below) continue;
    if (query.overOnly && !over) continue;
    candidates.push({
      item,
      row: {
        itemId: item.id,
        name: item.name,
        code: item.code,
        unit: item.unit,
        quantity: q,
        reorderLevel: item.reorderLevel,
        belowReorder: below,
        maxStock: item.maxStock,
        aboveMaximum: over,
        unitCost: valuesVisible ? (unitCost.get(item.id) ?? null) : null,
        value: valuesVisible ? (value.get(item.id) ?? null) : null,
        costMissing: valuesVisible ? (costMissing.get(item.id) ?? false) : null,
      },
    });
  }

  const dir = query.order === 'desc' ? -1 : 1;
  const text = (a: string | null, b: string | null): number => {
    if (a === null && b === null) return 0;
    if (a === null) return 1; // nulls last, whichever the direction
    if (b === null) return -1;
    return a.localeCompare(b, 'en', { sensitivity: 'base' }) * dir;
  };
  candidates.sort((a, b) => {
    let c = 0;
    if (query.sort === 'name') c = text(a.row.name, b.row.name);
    else if (query.sort === 'code') c = text(a.row.code, b.row.code);
    else if (query.sort === 'quantity') c = new Decimal(a.row.quantity).cmp(b.row.quantity) * dir;
    else c = new Decimal(a.row.value ?? '0').cmp(b.row.value ?? '0') * dir;
    return c !== 0 ? c : a.row.name.localeCompare(b.row.name, 'en', { sensitivity: 'base' }) || a.row.itemId.localeCompare(b.row.itemId);
  });

  const total = candidates.length;
  const start = (query.page - 1) * query.pageSize;
  const totalValue = valuesVisible ? candidates.reduce((sum, c) => sum.plus(c.row.value ?? '0'), new Decimal(0)).toFixed(2) : null;
  return {
    items: candidates.slice(start, start + query.pageSize).map((c) => c.row),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totals: { itemCount: total, lowStockCount: candidates.filter((c) => c.row.belowReorder).length, overStockCount: candidates.filter((c) => c.row.aboveMaximum).length, totalValue },
    asOf,
    valuesVisible,
    method: await methodInForce(ctx, asOf),
  };
}

// ----------------------------------------------------------------- by godown (#8)

export async function stockByGodown(ctx: InventoryCtx, query: StockByGodownQuery, valuesVisible: boolean): Promise<StockByGodownResponse> {
  const { date: asOf, booksStartDate } = await accountingService.resolveReadDate(ctx, query.asOf);
  await requireGodownExists(ctx, query.godownId);
  const page = await godownRepo.pageStockByGodown(ctx.client, {
    companyId: ctx.companyId,
    asOf,
    godownId: query.godownId ?? null,
    itemId: query.itemId ?? null,
    includeOpening: asOf >= booksStartDate,
    limit: query.pageSize,
    offset: (query.page - 1) * query.pageSize,
  });

  // Value of a godown's stock = its quantity at the company unit cost at `asOf` (T-1202 D3): one replay per godown on the page.
  const values = new Map<string, string>();
  if (valuesVisible) {
    const byGodown = new Map<string, string[]>();
    for (const r of page.rows) byGodown.set(r.godownId, [...(byGodown.get(r.godownId) ?? []), r.itemId]);
    for (const [godownId, itemIds] of byGodown) {
      const valuation = await valuationAsOf(ctx, { asOf, itemIds, godownId });
      for (const v of valuation.rows) values.set(`${godownId}:${v.itemId}`, v.value);
    }
  }
  return {
    rows: page.rows.map((r) => ({
      godownId: r.godownId,
      godownName: r.godownName,
      itemId: r.itemId,
      itemName: r.itemName,
      unit: r.unit,
      quantity: r.quantity,
      value: valuesVisible ? (values.get(`${r.godownId}:${r.itemId}`) ?? '0.00') : null,
    })),
    page: query.page,
    pageSize: query.pageSize,
    total: page.total,
    asOf,
    valuesVisible,
  };
}

// ----------------------------------------------------------------- item ledger (#9)

function rangeInvalid(field: 'from' | 'to'): AppError {
  return new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { [field]: [{ code: 'DATE_RANGE_INVALID' }] } });
}

async function requireGoods(ctx: InventoryCtx, itemId: string): Promise<mastersService.StockItem> {
  const [item] = await mastersService.getStockItems(ctx.client, ctx.companyId, [itemId]);
  if (!item) throw new AppError('MASTERS_ITEM_NOT_FOUND');
  if (item.itemType !== 'goods') throw new AppError('INVENTORY_ITEM_NOT_STOCKABLE', { item: item.name });
  return item;
}

export async function itemLedgerPage(ctx: InventoryCtx, itemId: string, query: ItemLedgerQuery, valuesVisible: boolean): Promise<ItemLedgerResponse> {
  const item = await requireGoods(ctx, itemId);
  await requireGodownExists(ctx, query.godownId);

  const { date: to, startMonth, booksStartDate } = await accountingService.resolveReadDate(ctx, query.to);
  const fy = financialYearOf(to, startMonth);
  const from = query.from ?? (fy.startDate < booksStartDate ? booksStartDate : fy.startDate);
  if (query.from) await accountingService.resolveReadDate(ctx, query.from); // books-start / maximum rules
  if (from > to) throw rangeInvalid('from');
  if (financialYearOf(from, startMonth).startDate !== fy.startDate) throw rangeInvalid('from'); // one financial year per request (D6)

  const result = await itemLedger(ctx, { itemId, from, to, ...(query.godownId ? { godownId: query.godownId } : {}) });
  const method = await methodInForce(ctx, to, itemId);

  const offset = (query.page - 1) * query.pageSize;
  const slice = result.rows.slice(offset, offset + query.pageSize);

  // Names: godowns in one query, document numbers one bulk lookup per source type (no N+1).
  const names = await godownRepo.godownNames(ctx.client, ctx.companyId, [...new Set(slice.map((r) => r.godownId).filter(Boolean))]);
  const idsByType = new Map<string, Set<string>>();
  for (const r of slice) {
    if (r.sourceType && r.sourceId) idsByType.set(r.sourceType, (idsByType.get(r.sourceType) ?? new Set()).add(r.sourceId));
  }
  const numbers = new Map<string, Map<string, string>>();
  for (const [type, ids] of idsByType) {
    const lookup = getStockSource(type)?.documentNumbers;
    if (lookup) numbers.set(type, await lookup(ctx.client, ctx.companyId, [...ids]));
  }

  const rows: ItemLedgerRow[] = slice.map((r) => ({
    movementId: r.movementId,
    date: r.date,
    kind: r.kind,
    documentType: r.sourceType,
    documentId: r.sourceId,
    documentNumber: r.sourceType && r.sourceId ? (numbers.get(r.sourceType)?.get(r.sourceId) ?? null) : null,
    godownId: r.godownId,
    godownName: names.get(r.godownId) ?? '',
    inQty: r.direction === 'in' ? r.quantity : qty4(0),
    outQty: r.direction === 'out' ? r.quantity : qty4(0),
    balanceQty: r.balanceQuantity,
    unitCost: show(valuesVisible, r.unitCost),
    inValue: show(valuesVisible, r.inValue),
    outValue: show(valuesVisible, r.outValue),
    balanceValue: show(valuesVisible, r.balanceValue),
    voided: false,
  }));

  // openingForPage: the balance after the last row of the previous page (page 1: the period opening).
  const previous = offset > 0 ? result.rows[offset - 1] : undefined;
  const openingForPage = previous
    ? { quantity: previous.balanceQuantity, value: show(valuesVisible, previous.balanceValue) }
    : { quantity: result.opening.quantity, value: show(valuesVisible, result.opening.value) };

  return {
    item: { id: item.id, name: item.name, code: item.code, unit: item.unit },
    method,
    opening: { quantity: result.opening.quantity, value: show(valuesVisible, result.opening.value) },
    openingForPage,
    rows,
    closing: { quantity: result.closing.quantity, value: show(valuesVisible, result.closing.value) },
    page: query.page,
    pageSize: query.pageSize,
    total: result.rows.length,
    valuesVisible,
  };
}

// ----------------------------------------------------------------- report reads (T-1708)

/** Name of a godown for a report's filter line; not-found answers like every godown filter. */
export async function godownNameOf(ctx: InventoryCtx, godownId: string): Promise<string> {
  const name = (await godownRepo.godownNames(ctx.client, ctx.companyId, [godownId])).get(godownId);
  if (name === undefined) throw new AppError('INVENTORY_GODOWN_NOT_FOUND');
  return name;
}

/**
 * T-1708 D2: valuation as on a date, every row a value. The same `valuationAsOf` replay the summary uses, so the
 * total is the closing stock the balance sheet shows. Negative stock is shown as it is (Q-INV-10 A). Inactive
 * items appear only while they hold stock (T-1203 D4). `total` is the number of rows, `totals` cover every row.
 */
export async function stockValuationReport(ctx: InventoryCtx, query: StockValuationQuery): Promise<StockValuationResponse> {
  const { date: asOf } = await accountingService.resolveReadDate(ctx, query.asOf);
  await requireGodownExists(ctx, query.godownId);
  const catalogue = await mastersService.listGoodsForStock(ctx.client, ctx.companyId, query.search);
  const valuation = await valuationAsOf(ctx, { asOf, ...(query.godownId ? { godownId: query.godownId } : {}) });
  const byItem = new Map(valuation.rows.map((r) => [r.itemId, r]));
  const ownMethods = await ownMethodsAt(ctx, asOf);

  const rows: StockValuationResponse['rows'] = [];
  let totalValue = new Decimal(0);
  let costMissingCount = 0;
  for (const item of catalogue) {
    const r = byItem.get(item.id);
    const quantity = r?.quantity ?? qty4(0);
    if (!r && new Decimal(quantity).isZero()) continue; // never moved: nothing to value
    if (item.status === 'inactive' && new Decimal(quantity).isZero()) continue;
    const value = r?.value ?? '0.00';
    totalValue = totalValue.plus(value);
    if (r?.costMissing) costMissingCount += 1;
    rows.push({ itemId: item.id, itemName: item.name, unit: item.unit, quantity, unitCost: r?.unitCost ?? '0.00', value, costMissing: r?.costMissing ?? false, ...(ownMethods.has(item.id) ? { ownMethod: ownMethods.get(item.id)! } : {}) });
  }
  rows.sort((a, b) => a.itemName.localeCompare(b.itemName, 'en', { sensitivity: 'base' }) || a.itemId.localeCompare(b.itemId));
  const start = (query.page - 1) * query.pageSize;
  return {
    meta: {
      key: 'stock_valuation',
      generatedAt: new Date().toISOString(),
      asOf,
      currency: 'INR',
      warnings: costMissingCount > 0 ? [{ code: 'REPORTS_STOCK_COST_MISSING', params: { count: String(costMissingCount) } }] : [],
    },
    asOf,
    method: await methodInForce(ctx, asOf),
    rows: rows.slice(start, start + query.pageSize),
    totals: { value: totalValue.toFixed(2), items: rows.length, costMissingCount },
    page: query.page,
    pageSize: query.pageSize,
    total: rows.length,
  };
}

/**
 * T-1708 D3: active items at or below their reorder level (the `isLow` rule, tested on the company-wide quantity
 * as in T-1203 D5). With `godownId` the quantity and shortfall shown are that godown's. Quantities only: no cost
 * or value for anyone. Sorted by shortfall, largest first.
 */
export async function lowStockReport(ctx: InventoryCtx, query: LowStockQuery): Promise<LowStockResponse> {
  const { date: asOf } = await accountingService.resolveReadDate(ctx, undefined);
  await requireGodownExists(ctx, query.godownId);
  const items = (await mastersService.listGoodsForStock(ctx.client, ctx.companyId)).filter((i) => i.status === 'active' && new Decimal(i.reorderLevel).gt(0));
  const rows: LowStockResponse['rows'] = [];
  if (items.length > 0) {
    const itemIds = items.map((i) => i.id);
    const company = new Map((await quantityOnHand(ctx, { asOf, itemIds })).map((r) => [r.itemId, r.quantity]));
    const scoped = query.godownId ? new Map((await quantityOnHand(ctx, { asOf, itemIds, godownId: query.godownId })).map((r) => [r.itemId, r.quantity])) : company;
    for (const item of items) {
      if (!isLow(item, company.get(item.id) ?? '0')) continue;
      const quantity = new Decimal(scoped.get(item.id) ?? '0');
      const shortfall = Decimal.max(new Decimal(item.reorderLevel).minus(quantity), 0);
      rows.push({
        itemId: item.id,
        itemName: item.name,
        unit: item.unit,
        quantity: quantity.toFixed(4),
        reorderLevel: new Decimal(item.reorderLevel).toFixed(4),
        shortfall: shortfall.toFixed(4),
        ...(query.godownId ? { godownId: query.godownId } : {}),
      });
    }
  }
  rows.sort((a, b) => new Decimal(b.shortfall).cmp(a.shortfall) || a.itemName.localeCompare(b.itemName, 'en', { sensitivity: 'base' }) || a.itemId.localeCompare(b.itemId));
  return { meta: { key: 'low_stock', generatedAt: new Date().toISOString(), asOf, currency: 'INR', warnings: [] }, asOf, rows, total: rows.length };
}

/**
 * T-6702: fast and slow stock. How much of each item went out in the period, how long what is left will last at that pace,
 * and which items did not move at all. Items with nothing in stock and nothing moved are left out. Slowest first.
 */
export async function stockSpeedReport(ctx: InventoryCtx, query: StockSpeedQuery): Promise<StockSpeedResponse> {
  const { today, booksStartDate } = await accountingService.resolveReadDate(ctx, undefined);
  if (query.dateFrom > query.dateTo || query.dateFrom > today) throw rangeInvalid('from');
  // Days still to come have no sales in them, so they must not slow the average down.
  const until = query.dateTo > today ? today : query.dateTo;
  const days = daysBetween(query.dateFrom, until) + 1;
  const catalogue = await mastersService.listGoodsForStock(ctx.client, ctx.companyId, query.search);
  const closingOf = new Map((await quantityOnHand(ctx, { asOf: until })).map((r) => [r.itemId, r.quantity]));
  const openingOf = new Map((await quantityOnHand(ctx, { asOf: addDays(query.dateFrom, -1) })).map((r) => [r.itemId, r.quantity]));
  const flowOf = new Map((await repo.sumItemFlow(ctx.client, ctx.companyId, query.dateFrom, until)).map((r) => [r.itemId, r]));

  const counts: StockSpeedResponse['counts'] = { fast: 0, normal: 0, slow: 0, not_moving: 0 };
  const rows: StockSpeedResponse['rows'] = [];
  for (const item of catalogue) {
    const flow = flowOf.get(item.id);
    const left = closingOf.get(item.id) ?? qty4(0);
    const moved = flow !== undefined && !(new Decimal(flow.inward).isZero() && new Decimal(flow.outward).isZero());
    if (new Decimal(left).isZero() && !moved) continue;
    const pace = speedOf({ outward: flow?.outward ?? '0', closing: left, days, fastDays: query.fastDays, slowDays: query.slowDays });
    counts[pace.speed] += 1;
    if (query.speed && query.speed !== pace.speed) continue;
    rows.push({
      itemId: item.id,
      itemName: item.name,
      unit: item.unit,
      // Before the books began the stock ledger is empty: the item's own opening stock is what was there.
      opening: query.dateFrom <= booksStartDate ? qty4(item.openingStock) : (openingOf.get(item.id) ?? qty4(0)),
      inward: flow?.inward ?? qty4(0),
      outward: flow?.outward ?? qty4(0),
      closing: left,
      lastOutOn: flow?.lastOutOn ?? null,
      ...pace,
    });
  }
  const order = { not_moving: 0, slow: 1, normal: 2, fast: 3 } as const;
  rows.sort((a, b) => order[a.speed] - order[b.speed] || (b.daysLeft ?? 0) - (a.daysLeft ?? 0) || a.itemName.localeCompare(b.itemName, 'en', { sensitivity: 'base' }) || a.itemId.localeCompare(b.itemId));
  return {
    meta: { key: 'stock_speed', generatedAt: new Date().toISOString(), range: { from: query.dateFrom, to: query.dateTo }, currency: 'INR', warnings: [] },
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    days,
    fastDays: query.fastDays,
    slowDays: query.slowDays,
    rows,
    counts,
    total: rows.length,
  };
}

// ----------------------------------------------------------------- nav summary (#10)

export async function inventorySummary(ctx: InventoryCtx): Promise<InventorySummaryResponse> {
  const [inventoryEnabled, multiGodown, godownCount] = await Promise.all([
    settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'inventory'),
    settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'multi_godown'),
    godownRepo.countGodowns(ctx.client, ctx.companyId, 'active'),
  ]);
  const items = (await mastersService.listGoodsForStock(ctx.client, ctx.companyId)).filter((i) => i.status === 'active');
  const reorderable = items.filter((i) => new Decimal(i.reorderLevel).gt(0));
  let lowStockCount = 0;
  if (reorderable.length > 0) {
    const { date: asOf } = await accountingService.resolveReadDate(ctx, undefined);
    const rows = await quantityOnHand(ctx, { asOf, itemIds: reorderable.map((i) => i.id) });
    const qty = new Map(rows.map((r) => [r.itemId, r.quantity]));
    lowStockCount = reorderable.filter((i) => isLow(i, qty.get(i.id) ?? '0')).length;
  }
  return { itemCount: items.length, godownCount, lowStockCount, multiGodown, inventoryEnabled };
}

// ----------------------------------------------------------------- valuation methods (#11, #12)

export async function valuationMethodsView(ctx: InventoryCtx): Promise<ValuationMethodsResponse> {
  const entries = await listValuationMethods(ctx);
  const explicit = await repo.listValuationMethodRows(ctx.client, ctx.companyId); // oldest first
  const settings = await accountingService.getSettings(ctx);
  const years: ValuationMethodsResponse['years'] = [];
  for (const e of entries) {
    const until = explicit.find((r) => r.startDate > e.startDate)?.startDate ?? null;
    let lockedReason: 'has_movements' | 'period_locked' | null = null;
    if (await repo.existsLiveMovementInRange(ctx.client, ctx.companyId, VALUED_KINDS, e.startDate, until)) lockedReason = 'has_movements';
    else if (settings.lockedThrough !== null && settings.lockedThrough >= e.startDate) lockedReason = 'period_locked';
    years.push({
      financialYearId: e.financialYearId,
      label: e.label,
      method: e.method,
      source: e.explicit ? 'set' : explicit.some((r) => r.startDate < e.startDate) ? 'inherited' : 'default',
      changeable: lockedReason === null,
      lockedReason,
    });
  }
  return { years };
}

export async function itemValuationMethodsView(ctx: InventoryCtx, itemId: string): Promise<ItemValuationMethods> {
  const item = await requireGoods(ctx, itemId);
  return { item: { id: item.id, name: item.name }, years: await itemValuationMethods(ctx, itemId) };
}

export async function setItemValuationMethodView(ctx: InventoryCtx, itemId: string, financialYearId: string, body: SetItemValuationMethodBody): Promise<ItemValuationMethods> {
  await setItemValuationMethod(ctx, await requireGoods(ctx, itemId), financialYearId, body.method);
  return itemValuationMethodsView(ctx, itemId);
}

export async function setValuationMethodView(ctx: InventoryCtx, financialYearId: string, body: SetValuationMethodBody): Promise<ValuationMethodsResponse> {
  const years = await accountingService.listFinancialYears(ctx);
  if (!years.some((y) => y.id === financialYearId)) throw new AppError('NUMBERING_FY_NOT_FOUND');
  await setValuationMethod(ctx, financialYearId, body.method);
  return valuationMethodsView(ctx);
}
