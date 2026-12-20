import { KIND_META } from '@books/shared';
import { Decimal } from 'decimal.js';
import * as repo from './inventory.repository.js';
import { ValuationReplay } from './inventory.valuation.js';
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
const DEFAULT_METHOD = 'weighted_average';
const VALUED_KINDS = Object.keys(KIND_META).filter((k) => KIND_META[k].valued);
const OPENING_ID = 'opening';
async function loadMethodResolver(ctx) {
    const startMonth = await accountingService.getFyStartMonth(ctx);
    const explicit = await repo.listValuationMethodRows(ctx.client, ctx.companyId); // oldest first
    const methodAt = (date) => {
        const fyStart = financialYearOf(date, startMonth).startDate;
        let found = DEFAULT_METHOD;
        for (const row of explicit) {
            if (row.startDate > fyStart)
                break;
            found = row.method;
        }
        return found;
    };
    const nextExplicitStart = (startDate) => explicit.find((r) => r.startDate > startDate)?.startDate ?? null;
    return { startMonth, methodAt, nextExplicitStart };
}
/** T-1203: the valuation method in force on `date` (explicit year row, else inherited, else weighted average). */
export async function methodInForce(ctx, date) {
    return (await loadMethodResolver(ctx)).methodAt(date);
}
export async function listValuationMethods(ctx) {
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
export async function setValuationMethod(ctx, financialYearId, method) {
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
        await recordOn(ctx.client, {
            action: AUDIT_ACTIONS.INVENTORY_VALUATION_METHOD_SET,
            scopeType: 'company',
            scopeId: ctx.companyId,
            companyId: ctx.companyId,
            entityType: 'financial_year',
            entityId: fy.id,
            summary: { label: fy.label, from: effectiveBefore, to: method, hadExplicitRow: existing !== null },
        }, { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId });
    }
    const entry = (await listValuationMethods(ctx)).find((e) => e.financialYearId === fy.id);
    if (!entry)
        throw new Error('setValuationMethod: financial year vanished.');
    return entry;
}
async function makeDriver(ctx) {
    const resolver = await loadMethodResolver(ctx);
    const settings = await accountingService.getSettings(ctx);
    const defaultGodown = await repo.findDefaultGodown(ctx.client, ctx.companyId);
    return { methodAt: resolver.methodAt, booksStartDate: settings.booksStartDate, defaultGodownId: defaultGodown?.id ?? null };
}
function openingRow(driver, o) {
    if (new Decimal(o.openingStock).isZero())
        return null;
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
/**
 * Replays every requested goods item up to `asOf`, feeding rows to `onRow` as they are
 * produced. One cursor-paged SQL stream (5,000 rows per fetch) ordered by item then
 * `(movement_date, seq)`; the replay runs per item in Node. Items with no movements are
 * still returned (opening only). Returns the replay per item.
 */
async function replayItems(ctx, driver, q, onRow) {
    const openings = new Map((await repo.listGoodsItemOpenings(ctx.client, ctx.companyId, q.itemIds)).map((o) => [o.itemId, o]));
    const replays = new Map();
    const handles = new Map();
    const handleOf = (itemId) => {
        let h = handles.get(itemId);
        if (!h) {
            if (!openings.has(itemId))
                return null; // a movement of a non-goods item cannot exist; ignore defensively
            const replay = new ValuationReplay({ methodAt: driver.methodAt });
            h = { itemId, replay };
            handles.set(itemId, h);
            replays.set(itemId, replay);
            const open = q.asOf >= driver.booksStartDate ? openingRow(driver, openings.get(itemId)) : null;
            if (open) {
                const applied = replay.apply(open); // applied unconditionally: an optional call would skip evaluating its arguments
                onRow?.(h, applied, open);
            }
        }
        return h;
    };
    let after = null;
    for (;;) {
        const page = await repo.pageMovementStream(ctx.client, { companyId: ctx.companyId, itemIds: q.itemIds, asOf: q.asOf, after, limit: PAGE_SIZE });
        for (const m of page) {
            const h = handleOf(m.itemId);
            if (!h)
                continue;
            const row = {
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
        if (page.length < PAGE_SIZE)
            break;
        const last = page[page.length - 1];
        after = { itemId: last.itemId, date: last.date, seq: last.seq };
    }
    // Items without any movement still answer (opening only, or zero).
    for (const id of openings.keys())
        handleOf(id);
    return replays;
}
const signed = (direction, quantity) => (direction === 'in' ? new Decimal(quantity) : new Decimal(quantity).negated());
export async function valuationAsOf(ctx, query) {
    const driver = await makeDriver(ctx);
    const godownQty = new Map();
    const onRow = query.godownId
        ? (item, _row, source) => {
            if (source.godownId !== query.godownId)
                return;
            godownQty.set(item.itemId, (godownQty.get(item.itemId) ?? new Decimal(0)).plus(signed(source.direction, source.quantity)));
        }
        : undefined;
    const replays = await replayItems(ctx, driver, { itemIds: query.itemIds ?? null, asOf: query.asOf }, onRow);
    let total = new Decimal(0);
    const rows = [];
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
export async function itemLedger(ctx, query) {
    if (query.from > query.to)
        throw new Error('itemLedger: from is after to.');
    const driver = await makeDriver(ctx);
    const godownId = query.godownId ?? null;
    let gQty = new Decimal(0);
    let opening = { quantity: '0.0000', unitCost: '0.0000', value: '0.00' };
    let closing = { ...opening, costMissing: false };
    const rows = [];
    const snapshot = (item, row) => godownId
        ? { quantity: gQty.toFixed(4), unitCost: row.companyUnitCost, value: item.replay.valueAt(gQty.toFixed(4)) }
        : { quantity: row.balanceQty, unitCost: row.companyUnitCost, value: row.balanceValue };
    const replays = await replayItems(ctx, driver, { itemIds: [query.itemId], asOf: query.to }, (item, row, source) => {
        const inGodown = godownId === null || source.godownId === godownId;
        if (godownId !== null && inGodown)
            gQty = gQty.plus(signed(source.direction, source.quantity));
        const snap = snapshot(item, row);
        if (source.date < query.from) {
            opening = snap;
        }
        else if (inGodown) {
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
    if (!replay)
        throw new AppError('INVENTORY_ITEM_NOT_STOCKABLE');
    closing = { ...closing, costMissing: replay.state().costMissing };
    return { opening, rows, closing };
}
/**
 * T-1704 D2: the closing stock value at the end of `date` (the whole-company valuation as of that day) and the
 * number of items whose value rests on a missing cost (Q-INV-10 A).
 */
export async function closingStockValue(ctx, date) {
    const result = await valuationAsOf(ctx, { asOf: date });
    return { value: result.totalValue, costMissingCount: result.rows.filter((r) => r.costMissing).length };
}
/** S0: the virtual opening at the books start date, Σ opening quantity x opening rate (T-1201 D7), rounded per item. */
async function booksStartStock(ctx) {
    const openings = await repo.listGoodsItemOpenings(ctx.client, ctx.companyId, null);
    let total = new Decimal(0);
    let missing = 0;
    for (const o of openings) {
        const qty = new Decimal(o.openingStock);
        if (qty.isZero())
            continue;
        const rate = new Decimal(o.openingStockRate);
        if (rate.isZero())
            missing += 1;
        total = total.plus(qty.times(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP));
    }
    return { value: total.toFixed(2), costMissingCount: missing };
}
/**
 * T-1704 D2: opening stock of a period starting on `date`: S0 when `date` is on or before the books start,
 * else the closing stock of the day before, so each financial year opens with the previous year's closing stock.
 */
export async function openingStockValue(ctx, date) {
    const settings = await accountingService.getSettings(ctx);
    if (date <= settings.booksStartDate)
        return booksStartStock(ctx);
    return closingStockValue(ctx, addDays(date, -1));
}
//# sourceMappingURL=inventory.valuation.service.js.map