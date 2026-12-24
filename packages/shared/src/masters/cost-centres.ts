import { z } from 'zod';

import { masterBaseFields, masterListQuery } from './common.js';

/** M21 — a branch, department or project that income and spending can be tagged with. */
export const listCostCentresQuery = masterListQuery;
export type ListCostCentresQuery = z.infer<typeof listCostCentresQuery>;

export const costCentreResponse = z.object({
  ...masterBaseFields,
  name: z.string(),
  code: z.string().nullable(),
});
export type CostCentreResponse = z.infer<typeof costCentreResponse>;

export const createCostCentreBody = z
  .object({ name: z.string().trim().min(1).max(80), code: z.string().trim().min(1).max(20).nullable().optional() })
  .strict();
export type CreateCostCentreBody = z.infer<typeof createCostCentreBody>;

export const updateCostCentreBody = createCostCentreBody.partial().strict();
export type UpdateCostCentreBody = z.infer<typeof updateCostCentreBody>;
