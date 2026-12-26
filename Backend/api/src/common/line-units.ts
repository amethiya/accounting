import { Decimal } from 'decimal.js';

export interface UnitItem {
  unit: string;
  altUnit: string | null;
  altUnitFactor: string | null;
}

/**
 * T-6602: the unit a sales or purchase line is in, and how many of the item's own unit it holds. A line made from another
 * document keeps that line's unit and number, even if the item has changed since. Null when the item has no such unit.
 */
export function resolveLineUnit(
  wanted: string | null | undefined,
  item: UnitItem,
  source?: { unit: string; unitFactor: string } | undefined,
): { unit: string; unitFactor: string } | null {
  const unit = wanted?.trim().toUpperCase();
  if (source) return !unit || unit === source.unit ? { unit: source.unit, unitFactor: source.unitFactor } : null;
  if (!unit || unit === item.unit) return { unit: item.unit, unitFactor: '1' };
  if (unit === item.altUnit && item.altUnitFactor) return { unit, unitFactor: new Decimal(item.altUnitFactor).toString() };
  return null;
}
