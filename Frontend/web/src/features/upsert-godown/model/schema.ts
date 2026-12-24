import { createGodownBody, updateGodownBody } from '@books/shared';
import type { CreateGodownBody, GodownView, UpdateGodownBody } from '@books/shared';
import { z } from 'zod';

import { zodIssueToken } from '../../../shared/i18n/index.js';

export interface GodownFormValues {
  name: string;
  code: string;
  address: string;
}

export function blankGodownFormValues(): GodownFormValues {
  return { name: '', code: '', address: '' };
}

export function godownToFormValues(godown: GodownView): GodownFormValues {
  return { name: godown.name, code: godown.code ?? '', address: godown.address ?? '' };
}

/** `''` -> absent on create, `''` -> `null` on update (the masters form rule). */
function emptyTo(mode: 'create' | 'edit', value: string): string | null | undefined {
  const trimmed = value.trim();
  if (trimmed !== '') return trimmed;
  return mode === 'create' ? undefined : null;
}

function toPayload(values: GodownFormValues, mode: 'create' | 'edit'): Record<string, unknown> {
  return {
    name: values.name.trim(),
    code: emptyTo(mode, values.code),
    address: emptyTo(mode, values.address),
  };
}

export function godownCreatePayload(values: GodownFormValues): CreateGodownBody {
  return createGodownBody.parse(toPayload(values, 'create'));
}

export function godownUpdatePayload(values: GodownFormValues): UpdateGodownBody {
  return updateGodownBody.parse(toPayload(values, 'edit'));
}

/** Client-side validation mirroring the API: every issue the shared body schema would raise. */
export function buildGodownFormSchema(mode: 'create' | 'edit') {
  return z
    .object({ name: z.string(), code: z.string(), address: z.string() })
    .superRefine((values, ctx) => {
      const schema = mode === 'create' ? createGodownBody : updateGodownBody;
      const result = schema.safeParse(toPayload(values, mode));
      if (!result.success) {
        for (const issue of result.error.issues) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: zodIssueToken(issue), path: issue.path });
        }
      }
    });
}
