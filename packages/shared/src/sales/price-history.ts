import { Decimal } from 'decimal.js';
import { z } from 'zod';

/** T-6503: what was charged or paid for an item before, for the person typing the next bill. */
export const priceHistoryRow = z.object({
  documentId: z.string().uuid(),
  number: z.string(),
  date: z.string(),
  partyId: z.string().uuid(),
  partyName: z.string(),
  quantity: z.string(),
  unit: z.string(),
  /** How many of the item's own unit one `unit` holds; the rate is for one `unit`. */
  unitFactor: z.string(),
  rate: z.string(),
  discountKind: z.enum(['percent', 'amount']).nullable(),
  discountValue: z.string().nullable(),
  pricesIncludeTax: z.boolean(),
});
export type PriceHistoryRow = z.infer<typeof priceHistoryRow>;

export const priceHistoryQuery = z.object({ itemId: z.string().uuid(), partyId: z.string().uuid().optional() });
export type PriceHistoryQuery = z.infer<typeof priceHistoryQuery>;

export const PRICE_HISTORY_ROWS = 20;

/** `last`: the newest bill of this item to the party asked about. `rows`: the newest bills of the item, whoever they went to. */
export const priceHistoryResponse = z.object({ last: priceHistoryRow.nullable(), rows: z.array(priceHistoryRow) });
export type PriceHistoryResponse = z.infer<typeof priceHistoryResponse>;

export const customerStandingQuery = z.object({ customerId: z.string().uuid() });
export type CustomerStandingQuery = z.infer<typeof customerStandingQuery>;

/** What a customer owes today, shown while their next bill is typed. */
export const customerStanding = z.object({
  outstanding: z.string(),
  creditLimit: z.string().nullable(),
  creditDays: z.number().int().nullable(),
  overdueCount: z.number().int(),
  overdueAmount: z.string(),
  oldestDueDate: z.string().nullable(),
});
export type CustomerStanding = z.infer<typeof customerStanding>;

/** Quantities added up unit by unit: 12 boxes and 3 kg are never one figure. What is not a number yet is left out. */
export function quantityTotals(lines: ReadonlyArray<{ quantity: string; unit: string | undefined }>): Array<{ unit: string; quantity: string }> {
  const sums = new Map<string, Decimal>();
  for (const { quantity, unit } of lines) {
    if (!unit || !/^\d+(\.\d+)?$/.test(quantity.trim())) continue;
    sums.set(unit, (sums.get(unit) ?? new Decimal(0)).plus(quantity.trim()));
  }
  return [...sums].map(([unit, sum]) => ({ unit, quantity: sum.toFixed() }));
}
