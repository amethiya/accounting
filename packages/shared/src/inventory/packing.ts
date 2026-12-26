import { Decimal } from 'decimal.js';
import { z } from 'zod';

import { isoDay, positiveQuantity, recordListQuery } from '../module-common/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/** Packing material that leaves stock when the goods packed in it are sold (T-6605). */
export const packingMaterialInput = z
  .object({
    materialItemId: z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).uuid(VALIDATION_CODES.REQUIRED),
    /** This much material for every `perQuantity` of the item. */
    quantity: positiveQuantity,
    perQuantity: positiveQuantity.default('1'),
    /** A part-filled box still uses a whole box. */
    roundUp: z.boolean().default(true),
  })
  .strict();
export type PackingMaterialInput = z.infer<typeof packingMaterialInput>;

export const packingSetupBody = z
  .object({ materials: z.array(packingMaterialInput).max(20, VALIDATION_CODES.TOO_MANY) })
  .strict()
  .superRefine((v, ctx) => {
    const seen = new Set<string>();
    v.materials.forEach((m, i) => {
      if (seen.has(m.materialItemId)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['materials', i, 'materialItemId'], message: VALIDATION_CODES.ALREADY_EXISTS });
      seen.add(m.materialItemId);
    });
  });
export type PackingSetupBody = z.infer<typeof packingSetupBody>;

const packingItem = z.object({ id: z.string().uuid(), name: z.string(), code: z.string().nullable(), unit: z.string() });
export const packingSetup = z.object({
  item: packingItem,
  materials: z.array(z.object({ material: packingItem, quantity: z.string(), perQuantity: z.string(), roundUp: z.boolean() })),
});
export type PackingSetup = z.infer<typeof packingSetup>;
export const packingListQuery = recordListQuery;

export const packingUsageQuery = z.object({ from: isoDay, to: isoDay }).refine((v) => v.from <= v.to, { path: ['to'], message: VALIDATION_CODES.DATE_RANGE_INVALID });
export type PackingUsageQuery = z.infer<typeof packingUsageQuery>;
export const packingUsage = z.object({
  rows: z.array(z.object({ material: packingItem, used: z.string(), onHand: z.string(), reorderLevel: z.string(), low: z.boolean() })),
});
export type PackingUsage = z.infer<typeof packingUsage>;

/** How much of a material goes with `quantity` of the item. */
export function packingNeeded(rule: { quantity: string; perQuantity: string; roundUp: boolean }, quantity: Decimal.Value): Decimal {
  const packs = new Decimal(quantity).div(rule.perQuantity);
  return (rule.roundUp ? packs.ceil() : packs).times(rule.quantity).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
}
