import { createExpenseCategoryBody, updateExpenseCategoryBody } from '@books/shared';
import type { CreateExpenseCategoryBody, ExpenseCategoryResponse, UpdateExpenseCategoryBody } from '@books/shared';
import { z } from 'zod';

import { zodIssueToken } from '../../../shared/i18n/index.js';

export interface ExpenseCategoryFormValues {
  name: string;
  ledgerId: string;
}

export function blankExpenseCategoryFormValues(): ExpenseCategoryFormValues {
  return { name: '', ledgerId: '' };
}

export function expenseCategoryToFormValues(expenseCategory: ExpenseCategoryResponse): ExpenseCategoryFormValues {
  return { name: expenseCategory.name, ledgerId: expenseCategory.ledgerId ?? '' };
}

/** `''` -> `undefined` on create, `''` -> `null` on update — clearing the ledger on edit sends `ledgerId: null` (T-0311 WP-E2's Expense Categories spec). */
function emptyToAbsent<M extends 'create' | 'edit'>(
  mode: M,
  value: string,
): M extends 'create' ? string | undefined : string | null {
  const trimmed = value.trim();
  if (trimmed !== '') {
    return trimmed as never;
  }
  return (mode === 'create' ? undefined : null) as never;
}

function toPayload(values: ExpenseCategoryFormValues, mode: 'create' | 'edit'): Record<string, unknown> {
  return {
    name: values.name.trim(),
    ledgerId: emptyToAbsent(mode, values.ledgerId),
  };
}

export function expenseCategoryCreatePayload(values: ExpenseCategoryFormValues): CreateExpenseCategoryBody {
  return createExpenseCategoryBody.parse(toPayload(values, 'create'));
}

export function expenseCategoryUpdatePayload(values: ExpenseCategoryFormValues): UpdateExpenseCategoryBody {
  return updateExpenseCategoryBody.parse(toPayload(values, 'edit'));
}

export function buildExpenseCategoryFormSchema(mode: 'create' | 'edit') {
  return z
    .object({
      name: z.string(),
      ledgerId: z.string(),
    })
    .superRefine((values, ctx) => {
      const payload = toPayload(values, mode);
      const schema = mode === 'create' ? createExpenseCategoryBody : updateExpenseCategoryBody;
      const result = schema.safeParse(payload);
      if (!result.success) {
        for (const issue of result.error.issues) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: zodIssueToken(issue), path: issue.path });
        }
      }
    });
}
