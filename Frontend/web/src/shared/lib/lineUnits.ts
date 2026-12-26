import { addQuantities, freeByOffer, itemUnitViews, lineRateInUnit, stockQuantityOf } from '@books/shared';
import type { BarcodeLookup, ItemResponse } from '@books/shared';

import { normalizeDecimalInput } from './money.js';

/** The second unit and free goods of one line on a sales or purchase form (T-6602, T-6603). */

/** What a picked item knows about its units and its offer. */
export interface ItemUnits {
  second?: { unit: string; factor: string } | null | undefined;
  /** "Buy 10, get 1", in the item's own unit. */
  offer?: { buy: string; free: string } | null | undefined;
}

export interface LineUnits {
  /** Empty = the item's own unit. */
  unit: string;
  unitFactor: string;
  freeQuantity: string;
  /** The person typed the free goods, so the item's offer no longer changes them. */
  freeTyped: boolean;
}

export const OWN_UNIT: LineUnits = { unit: '', unitFactor: '1', freeQuantity: '', freeTyped: false };

export function itemUnitsOf(item: Pick<ItemResponse, 'altUnit' | 'altUnitFactor' | 'schemeBuyQuantity' | 'schemeFreeQuantity'>): ItemUnits {
  const { secondUnit, offer } = itemUnitViews(item);
  return { second: secondUnit, offer };
}

const plain = (v: string): string => normalizeDecimalInput(v, 4) ?? '0';
const someOf = (v: string | null | undefined): boolean => /[1-9]/.test(v ?? '');

/** The free goods the item's offer gives on this quantity; empty when there are none. */
export function offeredFree(item: ItemUnits | null | undefined, quantity: string, unitFactor: string): string {
  if (!item?.offer) return '';
  const free = freeByOffer({ schemeBuyQuantity: item.offer.buy, schemeFreeQuantity: item.offer.free }, plain(quantity), unitFactor);
  return someOf(free) ? free : '';
}

interface SavedLine {
  quantity: string | null;
  item: { unit: string };
  unitFactor?: string | undefined;
  stockUnit?: string | undefined;
  freeQuantity?: string | undefined;
  secondUnit?: { unit: string; factor: string } | null | undefined;
  offer?: { buy: string; free: string } | null | undefined;
}
const trim = (v: string): string => (v.includes('.') ? v.replace(/\.?0+$/, '') : v);

/** A saved line's units, for the form. `ownUnit` is the item's own, which the line may not be in. */
export function unitsFromView(line: SavedLine): { item: ItemUnits; ownUnit: string; line: LineUnits } {
  const ownUnit = line.stockUnit ?? line.item.unit;
  const inSecond = line.item.unit !== ownUnit;
  const factor = line.unitFactor ?? '1';
  const item: ItemUnits = { second: inSecond ? { unit: line.item.unit, factor } : (line.secondUnit ?? null), offer: line.offer ?? null };
  const freeQuantity = someOf(line.freeQuantity) ? trim(line.freeQuantity ?? '') : '';
  return {
    item,
    ownUnit,
    line: { unit: inSecond ? line.item.unit : '', unitFactor: inSecond ? factor : '1', freeQuantity, freeTyped: freeQuantity !== offeredFree(item, trim(line.quantity ?? ''), inSecond ? factor : '1') },
  };
}

/** Changing the unit keeps what is charged for the same goods: a price per piece becomes the price of the box. */
export function inUnit(line: { rate: string; quantity: string } & LineUnits, item: ItemUnits, unit: string): Partial<LineUnits & { rate: string }> {
  const unitFactor = unit === '' ? '1' : (item.second?.factor ?? '1');
  const rate = normalizeDecimalInput(line.rate, 4);
  return {
    unit,
    unitFactor,
    ...(rate && someOf(rate) ? { rate: lineRateInUnit(rate, line.unitFactor, unitFactor) } : {}),
    ...(line.freeTyped ? {} : { freeQuantity: offeredFree(item, line.quantity, unitFactor) }),
  };
}

/** What the line takes out of stock or brings in, in the item's own unit, free goods included. */
export function stockQuantityText(line: Pick<LineUnits, 'unitFactor' | 'freeQuantity'> & { quantity: string }): string {
  return trim(stockQuantityOf({ quantity: plain(line.quantity), freeQuantity: plain(line.freeQuantity), unitFactor: line.unitFactor }).toFixed(4));
}

export const lineUnitsBody = (line: LineUnits): { unit?: string; freeQuantity?: string } => ({
  ...(line.unit ? { unit: line.unit } : {}),
  ...(someOf(line.freeQuantity) ? { freeQuantity: line.freeQuantity.trim() } : {}),
});

/** A line of a stored template, which keeps only the unit's name. */
export function unitsFromTemplate(item: ItemUnits | null | undefined, line: { quantity: string; unit?: string | null | undefined; freeQuantity?: string | null | undefined }): LineUnits {
  const second = item?.second && item.second.unit === line.unit ? item.second : null;
  const freeQuantity = someOf(line.freeQuantity) ? trim(line.freeQuantity ?? '') : '';
  const unitFactor = second?.factor ?? '1';
  return { unit: second?.unit ?? '', unitFactor, freeQuantity, freeTyped: freeQuantity !== offeredFree(item, trim(line.quantity), unitFactor) };
}

/** A typed quantity, with the free goods the offer gives on it unless the person typed those. */
export function withQuantity(line: LineUnits, item: ItemUnits | null | undefined, quantity: string, offersOn: boolean): { quantity: string; freeQuantity?: string } {
  return line.freeTyped || !offersOn ? { quantity } : { quantity, freeQuantity: offeredFree(item, quantity, line.unitFactor) };
}

interface ScanLine extends LineUnits {
  item: ({ id: string; unit: string } & ItemUnits) | null;
  quantity: string;
  rate: string;
  sourceLineId: string;
}

/**
 * One scanned barcode on a form's lines: more of a line that already has this item in this unit, else a new line in the
 * place of the first empty one. A line that came from another document is left alone.
 */
export function withScanned<L extends ScanLine>(lines: readonly L[], found: BarcodeLookup, make: () => L, isBlank: (line: L) => boolean, offersOn: boolean): L[] {
  const unit = found.unit === found.item.unit ? '' : found.unit;
  const more = lines.findIndex((l) => l.item?.id === found.item.id && l.unit === unit && l.sourceLineId === '');
  if (more >= 0) {
    return lines.map((l, i) => (i === more ? { ...l, ...withQuantity(l, l.item, addQuantities(plain(l.quantity), found.quantity), offersOn) } : l));
  }
  const fresh = make();
  const inItsUnit = unit === '' ? fresh : { ...fresh, ...inUnit(fresh, { ...fresh.item, second: { unit, factor: found.unitFactor } }, unit) };
  const line = { ...inItsUnit, ...withQuantity(inItsUnit, inItsUnit.item, trim(found.quantity), offersOn) };
  const blank = lines.findIndex(isBlank);
  return blank >= 0 ? lines.map((l, i) => (i === blank ? line : l)) : [...lines, line];
}
