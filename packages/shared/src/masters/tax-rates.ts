import { z } from 'zod';

import { masterBaseFields, masterListQuery, percentUpTo, rateString } from './common.js';

export const listTaxRatesQuery = masterListQuery;
export type ListTaxRatesQuery = z.infer<typeof listTaxRatesQuery>;

export const taxRateResponse = z.object({
  ...masterBaseFields,
  name: z.string(),
  rate: rateString,
  cessRate: rateString,
});
export type TaxRateResponse = z.infer<typeof taxRateResponse>;

/**
 * Catches typing slips, not a tax rule: the rates themselves stay the company's own data. Cess on some goods is well
 * over 100%, so it gets more room.
 */
const gstPercent = percentUpTo(100);
const cessPercent = percentUpTo(500);

export const createTaxRateBody = z.object({
  name: z.string().trim().min(1),
  rate: gstPercent,
  cessRate: cessPercent.optional(),
});
export type CreateTaxRateBody = z.infer<typeof createTaxRateBody>;

/** `.strict()` so sending `status` (or any other unknown field) here is a real `400 VALIDATION_FAILED`, not a silent no-op. */
export const updateTaxRateBody = z
  .object({
    name: z.string().trim().min(1).optional(),
    rate: gstPercent.optional(),
    cessRate: cessPercent.optional(),
  })
  .strict();
export type UpdateTaxRateBody = z.infer<typeof updateTaxRateBody>;
