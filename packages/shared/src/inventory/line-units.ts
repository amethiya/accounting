import { Decimal } from 'decimal.js';
import { z } from 'zod';

import { unsignedRateString } from '../masters/common.js';

/**
 * A line in a second unit and free goods (T-6602, T-6603). A line's quantity, rate and unit stay as typed, so its amounts
 * are worked out as before. What moves in stock is `(quantity + free) × factor`, in the item's own unit.
 */
export const lineUnitInputs = {
  /** The item's own unit or its second unit; left out, its own. A line made from another document keeps that line's unit. */
  unit: z.string().trim().min(1).max(12).nullish(),
  /** Goods given without charge with this line, in the line's unit. */
  freeQuantity: unsignedRateString.nullish(),
};

export const lineUnitViews = {
  /** How many of the item's own unit one unit of this line holds; "1" when they are the same. */
  unitFactor: z.string().optional(),
  /** The item's own unit. */
  stockUnit: z.string().optional(),
  freeQuantity: z.string().optional(),
  /** Free goods already returned by live notes; on an invoice or bill line. */
  returnedFree: z.string().optional(),
  /** The item's second unit and its offer, for a form that changes the line. */
  secondUnit: z.object({ unit: z.string(), factor: z.string() }).nullable().optional(),
  offer: z.object({ buy: z.string(), free: z.string() }).nullable().optional(),
};

/** The item's side of `lineUnitViews`. */
export function itemUnitViews(item: { altUnit: string | null; altUnitFactor: string | null; schemeBuyQuantity: string | null; schemeFreeQuantity: string | null }) {
  return {
    secondUnit: item.altUnit && item.altUnitFactor ? { unit: item.altUnit, factor: item.altUnitFactor } : null,
    offer: item.schemeBuyQuantity && item.schemeFreeQuantity ? { buy: item.schemeBuyQuantity, free: item.schemeFreeQuantity } : null,
  };
}

/** A price for one unit, as the price for another unit of the same goods: 10 a piece is 120 a box of 12. */
export function lineRateInUnit(rate: string, fromFactor: string, toFactor: string): string {
  return new Decimal(rate).div(fromFactor).times(toFactor).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed();
}

export interface LineAmounts {
  quantity: string | null;
  freeQuantity?: string | null | undefined;
  unitFactor?: string | null | undefined;
}

/** What the line means in the item's own unit, free goods included. */
export function stockQuantityOf(line: LineAmounts): Decimal {
  return new Decimal(line.quantity ?? 0).plus(line.freeQuantity ?? 0).times(line.unitFactor ?? 1).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
}

export interface FreeOffer {
  schemeBuyQuantity: string | null;
  schemeFreeQuantity: string | null;
}

/**
 * "Buy 10, get 1": the free goods an item's offer gives on `quantity`, in the line's unit. The offer is written in the
 * item's own unit. Nothing when the free goods are not a whole number of the line's unit.
 */
export function freeByOffer(offer: FreeOffer, quantity: string, unitFactor = '1'): string {
  if (!offer.schemeBuyQuantity || !offer.schemeFreeQuantity) return '0';
  const own = new Decimal(quantity || 0).times(unitFactor);
  const free = own.div(offer.schemeBuyQuantity).floor().times(offer.schemeFreeQuantity).div(unitFactor);
  return free.eq(free.floor()) || new Decimal(unitFactor).eq(1) ? free.toDecimalPlaces(4, Decimal.ROUND_DOWN).toString() : '0';
}

/**
 * The free goods that go along when part of a line moves on to another document: all that is left with the last of the
 * charged goods, otherwise a fair share, in whole units when the line's free goods are whole.
 */
export function freeShare(line: { quantity: string; freeQuantity: string }, take: Decimal.Value, left: { quantity: Decimal.Value; free: Decimal.Value }): string {
  const most = Decimal.max(left.free, 0);
  if (new Decimal(take).gte(left.quantity)) return most.toFixed(4);
  const share = new Decimal(line.freeQuantity).times(take).div(line.quantity);
  const whole = new Decimal(line.freeQuantity).isInteger();
  return Decimal.min(most, whole ? share.floor() : share.toDecimalPlaces(4, Decimal.ROUND_DOWN)).toFixed(4);
}

export const addQuantities = (a: string, b: string): string => new Decimal(a || 0).plus(b || 0).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed();
