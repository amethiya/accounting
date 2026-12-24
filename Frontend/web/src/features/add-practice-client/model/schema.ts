import { VALIDATION_CODES, createClientBody, gstinShape } from '@books/shared';
import type { CreateClientBody } from '@books/shared';
import { z } from 'zod';

import { zodIssueToken } from '../../../shared/i18n/index.js';

export interface AddClientFormValues {
  name: string;
  legalName: string;
  gstin: string;
  pan: string;
  stateCode: string;
  /** `1`..`12`, kept as a string for the select. April by default (Indian financial year). */
  fyStartMonth: string;
}

export const DEFAULT_FY_START_MONTH = '4';

export function blankAddClientValues(): AddClientFormValues {
  return { name: '', legalName: '', gstin: '', pan: '', stateCode: '', fyStartMonth: DEFAULT_FY_START_MONTH };
}

function absent(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

export function addClientPayload(values: AddClientFormValues): Record<string, unknown> {
  return {
    name: values.name.trim(),
    legalName: absent(values.legalName),
    gstin: absent(values.gstin.toUpperCase()),
    pan: absent(values.pan.toUpperCase()),
    stateCode: absent(values.stateCode),
    financialYearStartMonth: Number.parseInt(values.fyStartMonth, 10),
  };
}

export function parseAddClient(values: AddClientFormValues): CreateClientBody {
  return createClientBody.parse(addClientPayload(values));
}

/**
 * Client-side validation that mirrors `createClientBody` plus the GSTIN formats and the
 * GSTIN/state mirror rule Masters uses. Every problem is a validation-code token, translated
 * where it is shown (`useFieldErrorText`).
 */
export const addClientFormSchema = z
  .object({
    name: z.string(),
    legalName: z.string(),
    gstin: z.string(),
    pan: z.string(),
    stateCode: z.string(),
    fyStartMonth: z.string(),
  })
  .superRefine((values, ctx) => {
    const result = createClientBody.safeParse(addClientPayload(values));
    if (!result.success) {
      for (const issue of result.error.issues) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: zodIssueToken(issue), path: issue.path });
      }
    }
    const gstin = values.gstin.trim().toUpperCase();
    if (gstin) {
      const shape = gstinShape.safeParse(gstin);
      if (!shape.success) {
        for (const issue of shape.error.issues) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: zodIssueToken(issue), path: ['gstin'] });
        }
      } else if (values.stateCode.trim() && gstin.slice(0, 2) !== values.stateCode.trim()) {
        const message = VALIDATION_CODES.GSTIN_STATE_MISMATCH;
        ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: ['gstin'] });
        ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: ['stateCode'] });
      }
    }
  });
