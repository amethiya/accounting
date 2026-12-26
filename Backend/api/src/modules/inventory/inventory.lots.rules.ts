import type { ErrorReason, LotPick, LotPickView, StockMovementKind } from '@books/shared';
import { Decimal } from 'decimal.js';

import { AppError } from '../../common/errors.js';

/**
 * Which batch or serial number each stock movement is of. Pure: it works on a `LotBook` (what is in stock now) and
 * changes that book as it goes, so a dry run and a real posting reach the same answer.
 *
 * Words used here: a "lot" is a batch, or one single unit of an item tracked by serial number.
 * "Without a lot" = on hand, less what the lots add up to: stock nobody has named a batch for yet.
 */
export interface LotItem {
  id: string;
  name: string;
  tracking: 'batch' | 'serial';
  tracksExpiry: boolean;
}

export interface LotState {
  /** Null until a new lot is saved. */
  id: string | null;
  itemId: string;
  code: string;
  expiryOn: string | null;
  /** Quantity left per store. */
  left: Map<string, Decimal>;
  /** The expiry date was typed for a lot that had none. */
  expiryAdded?: boolean;
}

export interface LotBook {
  /** Tracked items only: an item missing here has no lots. */
  items: Map<string, LotItem>;
  lots: LotState[];
  /** Quantity on hand per `stockKey`. */
  onHand: Map<string, Decimal>;
}

export interface LotLine {
  itemId: string;
  itemName: string;
  godownId: string;
  direction: 'in' | 'out';
  kind: StockMovementKind;
  quantity: Decimal;
  lots?: readonly LotPick[] | undefined;
  /** The arriving half of a move between stores: the same lots as the line just before it. */
  sameLotsAsPrevious?: boolean | undefined;
}

export interface LotEntry {
  lineIndex: number;
  lot: LotState;
  direction: 'in' | 'out';
  quantity: Decimal;
}

export interface LotResult {
  entries: LotEntry[];
  /** Per line: the lots that moved, automatic choices included. */
  perLine: LotPickView[][];
  /** Incoming tracked goods nobody named a lot for. */
  missing: Array<{ itemId: string; item: string; quantity: string }>;
}

/** Goods past their date must not reach a customer or go into a product. Sending them back or writing them off is fine. */
const REFUSES_EXPIRED: ReadonlySet<StockMovementKind> = new Set<StockMovementKind>(['sale_out', 'challan_out', 'production_out']);
/** These screens have no place to choose a serial number, so stock may leave without one and be settled on the Batches page. */
const MAY_SKIP_SERIALS: ReadonlySet<StockMovementKind> = new Set<StockMovementKind>(['production_out', 'packing_out']);
/** A customer can only bring back a lot we once had. */
const NEEDS_KNOWN_LOT: ReadonlySet<StockMovementKind> = new Set<StockMovementKind>(['sales_return_in']);

const ZERO = new Decimal(0);
export const stockKey = (itemId: string, godownId: string): string => `${itemId}|${godownId}`;
const sameCode = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
export const leftIn = (lot: LotState, godownId: string): Decimal => lot.left.get(godownId) ?? ZERO;
export const isExpired = (lot: Pick<LotState, 'expiryOn'>, on: string): boolean => lot.expiryOn !== null && lot.expiryOn < on;
const refuse = (reason: ErrorReason, params: Record<string, string>): AppError => new AppError(reason, params as never);

export function withoutLot(book: LotBook, itemId: string, godownId: string): Decimal {
  const named = book.lots.filter((l) => l.itemId === itemId).reduce((sum, l) => sum.plus(leftIn(l, godownId)), ZERO);
  return (book.onHand.get(stockKey(itemId, godownId)) ?? ZERO).minus(named);
}

/** Checks what was typed, before looking at any stock. */
export function assertPicks(item: LotItem, picks: readonly LotPick[], quantity: Decimal): void {
  const seen = new Set<string>();
  let sum = ZERO;
  for (const p of picks) {
    const key = p.code.trim().toLowerCase();
    if (seen.has(key)) throw refuse('INVENTORY_LOT_REPEATED', { item: item.name, lot: p.code });
    seen.add(key);
    if (item.tracking === 'serial' && !new Decimal(p.quantity).eq(1)) throw refuse('INVENTORY_SERIAL_ONE_EACH', { item: item.name, lot: p.code });
    sum = sum.plus(p.quantity);
  }
  if (sum.gt(quantity)) throw refuse('INVENTORY_LOT_QUANTITY', { item: item.name });
}

const findLot = (book: LotBook, itemId: string, code: string): LotState | undefined => book.lots.find((l) => l.itemId === itemId && sameCode(l.code, code));

function change(lot: LotState, godownId: string, by: Decimal): void {
  lot.left.set(godownId, leftIn(lot, godownId).plus(by));
}

/** Puts named goods into a store, opening a lot the first time its code is seen. */
export function putIn(book: LotBook, item: LotItem, godownId: string, picks: readonly LotPick[], knownOnly = false): Array<{ lot: LotState; quantity: Decimal }> {
  return picks.map((p) => {
    const names = { item: item.name, lot: p.code };
    const expiryOn = p.expiryOn ?? null;
    let lot = findLot(book, item.id, p.code);
    if (!lot) {
      if (knownOnly) throw refuse('INVENTORY_LOT_NOT_FOUND', names);
      if (item.tracksExpiry && !expiryOn) throw refuse('INVENTORY_LOT_EXPIRY_REQUIRED', names);
      lot = { id: null, itemId: item.id, code: p.code.trim(), expiryOn, left: new Map() };
      book.lots.push(lot);
    } else if (expiryOn && lot.expiryOn && expiryOn !== lot.expiryOn) {
      throw refuse('INVENTORY_LOT_EXPIRY_DIFFERS', { ...names, expiry: lot.expiryOn });
    } else if (expiryOn && !lot.expiryOn) {
      lot.expiryOn = expiryOn;
      lot.expiryAdded = true;
    }
    if (item.tracking === 'serial' && [...lot.left.values()].some((q) => q.gt(0))) throw refuse('INVENTORY_SERIAL_IN_STOCK', names);
    const quantity = new Decimal(p.quantity);
    change(lot, godownId, quantity);
    return { lot, quantity };
  });
}

/** Takes the named goods out of a store. */
export function takeOut(
  book: LotBook,
  item: LotItem,
  godownId: string,
  picks: readonly LotPick[],
  opts: { refuseExpiredOn: string | null },
): Array<{ lot: LotState; quantity: Decimal }> {
  return picks.map((p) => {
    const names = { item: item.name, lot: p.code };
    const lot = findLot(book, item.id, p.code);
    if (!lot) throw refuse('INVENTORY_LOT_NOT_FOUND', names);
    if (opts.refuseExpiredOn && isExpired(lot, opts.refuseExpiredOn)) throw refuse('INVENTORY_LOT_EXPIRED', { ...names, expiry: lot.expiryOn ?? '' });
    const quantity = new Decimal(p.quantity);
    const left = leftIn(lot, godownId);
    if (left.lt(quantity)) throw refuse('INVENTORY_LOT_SHORT', { ...names, available: Decimal.max(left, 0).toString() });
    change(lot, godownId, quantity.negated());
    return { lot, quantity };
  });
}

/** Lots with something left in the store, the one that expires first on top; no date goes last. */
function firstToExpire(book: LotBook, itemId: string, godownId: string): LotState[] {
  return book.lots
    .map((lot, i) => ({ lot, i }))
    .filter(({ lot }) => lot.itemId === itemId && leftIn(lot, godownId).gt(0))
    .sort((a, b) => (a.lot.expiryOn ?? '9999').localeCompare(b.lot.expiryOn ?? '9999') || a.i - b.i)
    .map(({ lot }) => lot);
}

/**
 * What was not named on an outgoing line. A batch is chosen by itself, first to expire first. A serial number never is:
 * only a person can see which unit is leaving.
 */
function takeRest(book: LotBook, item: LotItem, line: LotLine, rest: Decimal, date: string): Array<{ lot: LotState; quantity: Decimal }> {
  const stocked = firstToExpire(book, item.id, line.godownId);
  const unnamed = Decimal.max(withoutLot(book, item.id, line.godownId), 0);
  if (item.tracking === 'serial') {
    if (unnamed.lt(rest) && stocked.length > 0 && !MAY_SKIP_SERIALS.has(line.kind)) throw refuse('INVENTORY_SERIAL_REQUIRED', { item: item.name });
    return [];
  }
  const refuseExpired = REFUSES_EXPIRED.has(line.kind);
  const taken: Array<{ lot: LotState; quantity: Decimal }> = [];
  let left = rest;
  for (const lot of stocked) {
    if (left.lte(0)) break;
    if (refuseExpired && isExpired(lot, date)) continue;
    const quantity = Decimal.min(left, leftIn(lot, line.godownId));
    change(lot, line.godownId, quantity.negated());
    taken.push({ lot, quantity });
    left = left.minus(quantity);
  }
  if (refuseExpired && left.gt(unnamed) && stocked.some((l) => isExpired(l, date))) throw refuse('INVENTORY_LOT_ONLY_EXPIRED', { item: item.name });
  return taken;
}

const view = (e: { lot: LotState; quantity: Decimal }): LotPickView => ({ code: e.lot.code, expiryOn: e.lot.expiryOn, quantity: e.quantity.toFixed(4) });

/** Works out the lots of every line of one document, in order. Throws the first thing a person has to put right. */
export function resolveLots(book: LotBook, date: string, lines: readonly LotLine[]): LotResult {
  const entries: LotEntry[] = [];
  const perLine: LotPickView[][] = [];
  const missing: LotResult['missing'] = [];
  let previous: Array<{ lot: LotState; quantity: Decimal }> = [];

  lines.forEach((line, lineIndex) => {
    const item = book.items.get(line.itemId);
    const picks = line.lots ?? [];
    let moved: Array<{ lot: LotState; quantity: Decimal }> = [];
    if (!item) {
      if (picks.length > 0) throw refuse('INVENTORY_LOT_NOT_TRACKED', { item: line.itemName });
    } else if (line.sameLotsAsPrevious) {
      moved = previous;
      for (const m of moved) change(m.lot, line.godownId, m.quantity);
    } else {
      assertPicks(item, picks, line.quantity);
      const rest = line.quantity.minus(picks.reduce((sum, p) => sum.plus(p.quantity), ZERO));
      if (line.direction === 'in') {
        moved = putIn(book, item, line.godownId, picks, NEEDS_KNOWN_LOT.has(line.kind));
        if (rest.gt(0)) missing.push({ itemId: item.id, item: item.name, quantity: rest.toString() });
      } else {
        moved = takeOut(book, item, line.godownId, picks, { refuseExpiredOn: REFUSES_EXPIRED.has(line.kind) ? date : null });
        if (rest.gt(0)) {
          for (const t of takeRest(book, item, line, rest, date)) {
            const named = moved.find((m) => m.lot === t.lot);
            if (named) named.quantity = named.quantity.plus(t.quantity);
            else moved.push(t);
          }
        }
      }
    }
    if (item) {
      const key = stockKey(line.itemId, line.godownId);
      book.onHand.set(key, (book.onHand.get(key) ?? ZERO).plus(line.direction === 'in' ? line.quantity : line.quantity.negated()));
    }
    for (const m of moved) entries.push({ lineIndex, lot: m.lot, direction: line.direction, quantity: m.quantity });
    perLine.push(moved.map(view));
    previous = moved;
  });
  return { entries, perLine, missing };
}

/**
 * The lots a document takes over from the one it is made from (a return from its invoice, an invoice from its challan).
 * All of them for the whole quantity; one lot can also be cut down. With several and only part of the goods moving,
 * nobody but the user knows which, so none are taken.
 */
export function carryLots(from: readonly LotPickView[], quantity: Decimal.Value): LotPickView[] {
  const total = from.reduce((sum, l) => sum.plus(l.quantity), ZERO);
  if (total.lte(quantity)) return [...from];
  return from.length === 1 ? [{ ...from[0]!, quantity: new Decimal(quantity).toFixed(4) }] : [];
}

/** `B12 × 5, B13 × 2` for a review summary; a serial number stands by itself. */
export const lotsLabel = (lots: readonly LotPickView[]): string | null =>
  lots.length === 0 ? null : lots.map((l) => (new Decimal(l.quantity).eq(1) ? l.code : `${l.code} × ${new Decimal(l.quantity).toString()}`)).join(', ');
