import { z } from 'zod';

/** T-1901 D3/D4: the per-company GST choices. */
export const GST_RETURN_FREQUENCIES = ['monthly', 'quarterly'] as const;
export const GST_ITC_BASES = ['matched_2b', 'books'] as const;
export const GST_AATO_BANDS = ['upto_5cr', 'above_5cr'] as const;
/** The three ways a 0 % supply is reported (Q-GST-13 A). */
export const GST_SUPPLY_CATEGORIES = ['nil_rated', 'exempt', 'non_gst'] as const;

export const gstReturnFrequency = z.enum(GST_RETURN_FREQUENCIES);
export const gstItcBasis = z.enum(GST_ITC_BASES);
export const gstAatoBand = z.enum(GST_AATO_BANDS);
export const gstSupplyCategory = z.enum(GST_SUPPLY_CATEGORIES);
export type GstReturnFrequency = z.infer<typeof gstReturnFrequency>;
export type GstItcBasis = z.infer<typeof gstItcBasis>;
export type GstAatoBand = z.infer<typeof gstAatoBand>;
export type GstSupplyCategory = z.infer<typeof gstSupplyCategory>;

export const gstSettingsView = z.object({
  returnFrequency: gstReturnFrequency,
  itcBasis: gstItcBasis,
  aatoBand: gstAatoBand,
  version: z.number().int(),
  updatedAt: z.string(),
  updatedBy: z.object({ id: z.string().uuid(), name: z.string() }).nullable(),
});
export type GstSettingsView = z.infer<typeof gstSettingsView>;

export const updateGstSettingsBody = z.object({
  returnFrequency: gstReturnFrequency.optional(),
  itcBasis: gstItcBasis.optional(),
  aatoBand: gstAatoBand.optional(),
  expectedVersion: z.number().int().min(1),
});
export type UpdateGstSettingsBody = z.infer<typeof updateGstSettingsBody>;

export const gstRateClassificationRow = z.object({
  taxRateId: z.string().uuid(),
  name: z.string(),
  rate: z.string(),
  category: gstSupplyCategory.nullable(),
  /** What the returns use: the stored category, or `nil_rated` while unclassified. */
  effectiveCategory: gstSupplyCategory,
});
export type GstRateClassificationRow = z.infer<typeof gstRateClassificationRow>;
export const gstRateClassificationsResponse = z.object({ items: z.array(gstRateClassificationRow) });

export const setRateClassificationsBody = z.object({
  items: z
    .array(z.object({ taxRateId: z.string().uuid(), category: gstSupplyCategory.nullable() }))
    .min(1)
    .max(100),
});
export type SetRateClassificationsBody = z.infer<typeof setRateClassificationsBody>;
