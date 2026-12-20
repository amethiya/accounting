import { z } from 'zod';

import { masterBaseFields, masterListQuery, rateString } from './common.js';

export const listTaxRatesQuery = masterListQuery;
export type ListTaxRatesQuery = z.infer<typeof listTaxRatesQuery>;

export const taxRateResponse = z.object({
  ...masterBaseFields,
  name: z.string(),
  rate: rateString,
  cessRate: rateString,
});
export type TaxRateResponse = z.infer<typeof taxRateResponse>;

export const createTaxRateBody = z.object({
  name: z.string().trim().min(1),
  rate: rateString,
  cessRate: rateString.optional(),
});
export type CreateTaxRateBody = z.infer<typeof createTaxRateBody>;

/** `.strict()` so sending `status` (or any other unknown field) here is a real `400 VALIDATION_FAILED`, not a silent no-op. */
export const updateTaxRateBody = z
  .object({
    name: z.string().trim().min(1).optional(),
    rate: rateString.optional(),
    cessRate: rateString.optional(),
  })
  .strict();
export type UpdateTaxRateBody = z.infer<typeof updateTaxRateBody>;
