import { createTaxRateBody, updateTaxRateBody } from '@books/shared';
import type { CreateTaxRateBody, TaxRateResponse, UpdateTaxRateBody } from '@books/shared';
import { z } from 'zod';

import { zodIssueToken } from '../../../shared/i18n/index.js';

export interface TaxRateFormValues {
  name: string;
  rate: string;
  cessRate: string;
}

export function blankTaxRateFormValues(): TaxRateFormValues {
  return { name: '', rate: '0.0000', cessRate: '0.0000' };
}

export function taxRateToFormValues(taxRate: TaxRateResponse): TaxRateFormValues {
  return { name: taxRate.name, rate: taxRate.rate, cessRate: taxRate.cessRate };
}

function toPayload(values: TaxRateFormValues): Record<string, unknown> {
  return {
    name: values.name.trim(),
    rate: values.rate,
    cessRate: values.cessRate,
  };
}

export function taxRateCreatePayload(values: TaxRateFormValues): CreateTaxRateBody {
  return createTaxRateBody.parse(toPayload(values));
}

export function taxRateUpdatePayload(values: TaxRateFormValues): UpdateTaxRateBody {
  return updateTaxRateBody.parse(toPayload(values));
}

export function buildTaxRateFormSchema(mode: 'create' | 'edit') {
  return z
    .object({
      name: z.string(),
      rate: z.string(),
      cessRate: z.string(),
    })
    .superRefine((values, ctx) => {
      const payload = toPayload(values);
      const schema = mode === 'create' ? createTaxRateBody : updateTaxRateBody;
      const result = schema.safeParse(payload);
      if (!result.success) {
        for (const issue of result.error.issues) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: zodIssueToken(issue), path: issue.path });
        }
      }
    });
}
