import { Decimal } from 'decimal.js';

/** The arithmetic of making things: quantities, costs and the check that nothing is made from itself. No I/O. */
export interface RecipeMaterial {
  itemId: string;
  quantity: string;
  wastePercent: string;
}
export interface Recipe {
  itemId: string;
  makes: string;
  extraCost: string;
  lines: RecipeMaterial[];
}
const ZERO = new Decimal(0);
const cents = (v: Decimal): Decimal => v.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/** What `quantity` units need of one material, waste included. Never rounds a small need down to nothing. */
export function neededFor(recipe: Pick<Recipe, 'makes'>, line: RecipeMaterial, quantity: Decimal.Value): string {
  const need = new Decimal(line.quantity).times(quantity).div(recipe.makes).times(new Decimal(line.wastePercent).div(100).plus(1));
  return Decimal.max(need.toDecimalPlaces(4, Decimal.ROUND_HALF_UP), '0.0001').toFixed(4);
}
export const extraCostFor = (recipe: Pick<Recipe, 'makes' | 'extraCost'>, quantity: Decimal.Value): string => cents(new Decimal(recipe.extraCost).times(quantity).div(recipe.makes)).toFixed(2);

/** The first material that is itself made, at any depth, from `itemId`; null when there is none. */
export function findLoop(recipes: ReadonlyMap<string, Pick<Recipe, 'lines'>>, itemId: string, materials: readonly string[]): string | null {
  const reaches = (from: string, seen: Set<string>): boolean => {
    if (from === itemId) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    return (recipes.get(from)?.lines ?? []).some((l) => reaches(l.itemId, seen));
  };
  return materials.find((m) => reaches(m, new Set())) ?? null;
}

export interface UnitCost {
  cost: Decimal;
  missing: boolean;
}
/**
 * What one unit should cost today. A material in stock costs what stock says; one that is not, but is made here, costs
 * what its own recipe adds up to; otherwise its last known buying price.
 */
export function rollUp(recipes: ReadonlyMap<string, Recipe>, priceOf: (itemId: string) => string | null, itemId: string): UnitCost {
  const known = new Map<string, UnitCost>();
  const materialCost = (id: string): UnitCost => {
    const price = priceOf(id);
    if (price !== null && new Decimal(price).gt(0)) return { cost: new Decimal(price), missing: false };
    return recipes.has(id) ? made(id) : { cost: ZERO, missing: true };
  };
  const made = (id: string): UnitCost => {
    const cached = known.get(id);
    if (cached) return cached;
    known.set(id, { cost: ZERO, missing: true });
    const recipe = recipes.get(id)!;
    let total = new Decimal(recipe.extraCost).div(recipe.makes);
    let missing = false;
    for (const line of recipe.lines) {
      const unit = materialCost(line.itemId);
      total = total.plus(unit.cost.times(neededFor({ makes: '1' }, line, 1)).div(recipe.makes));
      missing ||= unit.missing;
    }
    const result = { cost: total, missing };
    known.set(id, result);
    return result;
  };
  return recipes.has(itemId) ? made(itemId) : materialCost(itemId);
}

/**
 * The material cost a finish step takes: its share of what was used and is in no finished goods yet. The last step takes
 * all that is left, so an order never closes with cost stuck in it.
 */
export function materialShare(input: { used: Decimal.Value; absorbed: Decimal.Value; left: Decimal.Value; processed: Decimal.Value; last: boolean }): string {
  const open = Decimal.max(new Decimal(input.used).minus(input.absorbed), 0);
  const left = new Decimal(input.left);
  if (input.last || left.lte(input.processed)) return cents(open).toFixed(2);
  return cents(open.times(input.processed).div(left)).toFixed(2);
}

/** Cost of one good unit: materials and other cost, less what is kept as scrap, over the good units. */
export function unitCostOf(input: { materials: Decimal.Value; extra: Decimal.Value; byproduct: Decimal.Value; good: Decimal.Value }): string {
  const good = new Decimal(input.good);
  if (good.lte(0)) return '0.0000';
  return Decimal.max(new Decimal(input.materials).plus(input.extra).minus(input.byproduct), 0).div(good).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4);
}
