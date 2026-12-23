import { createCostCentreBody } from '@books/shared';
import type { CreateCostCentreBody } from '@books/shared';
import { z } from 'zod';

import { zodIssueToken } from '../../../shared/i18n/index.js';

export interface CostCentreFormValues {
  name: string;
  code: string;
}

/** An empty code is sent as null, so clearing it on edit removes it. */
export function costCentrePayload(values: CostCentreFormValues): CreateCostCentreBody {
  return { name: values.name.trim(), code: values.code.trim() || null };
}

export const costCentreFormSchema = z.object({ name: z.string(), code: z.string() }).superRefine((values, ctx) => {
  const result = createCostCentreBody.safeParse(costCentrePayload(values));
  if (result.success) return;
  for (const issue of result.error.issues) ctx.addIssue({ code: z.ZodIssueCode.custom, message: zodIssueToken(issue), path: issue.path });
});
