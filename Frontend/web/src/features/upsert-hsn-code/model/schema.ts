import { VALIDATION_CODES, createHsnCodeBody, updateHsnCodeBody } from '@books/shared';
import type { CreateHsnCodeBody, HsnCodeResponse, HsnKind, UpdateHsnCodeBody } from '@books/shared';
import { z } from 'zod';

import { zodIssueToken } from '../../../shared/i18n/index.js';

export interface HsnCodeFormValues {
  kind: HsnKind;
  code: string;
  description: string;
  defaultTaxRateId: string;
}

export function blankHsnCodeFormValues(): HsnCodeFormValues {
  return { kind: 'hsn', code: '', description: '', defaultTaxRateId: '' };
}

export function hsnCodeToFormValues(hsnCode: HsnCodeResponse): HsnCodeFormValues {
  return {
    kind: hsnCode.kind,
    code: hsnCode.code,
    description: hsnCode.description,
    defaultTaxRateId: hsnCode.defaultTaxRateId ?? '',
  };
}

/** `''` -> `undefined` on create, `''` -> `null` on update (T-0311 form-only preprocessing rule). */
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

function toPayload(values: HsnCodeFormValues, mode: 'create' | 'edit'): Record<string, unknown> {
  return {
    kind: values.kind,
    code: values.code.trim(),
    description: values.description.trim(),
    defaultTaxRateId: emptyToAbsent(mode, values.defaultTaxRateId),
  };
}

export function hsnCodeCreatePayload(values: HsnCodeFormValues): CreateHsnCodeBody {
  return createHsnCodeBody.parse(toPayload(values, 'create'));
}

export function hsnCodeUpdatePayload(values: HsnCodeFormValues): UpdateHsnCodeBody {
  return updateHsnCodeBody.parse(toPayload(values, 'edit'));
}

/** `code` length by `kind` — mirrors the service (T-0311 WP-E2's HSN/SAC spec): 4, 6 or 8 digits for `hsn`, exactly 6 for `sac`. Not expressible in the shared Zod schema alone since it needs the sibling `kind` field (same reasoning as `createHsnCodeBody`'s own doc comment). */
function isValidCodeLength(kind: HsnKind, digits: string): boolean {
  if (kind === 'sac') {
    return digits.length === 6;
  }
  return digits.length === 4 || digits.length === 6 || digits.length === 8;
}

export function buildHsnCodeFormSchema(mode: 'create' | 'edit') {
  return z
    .object({
      kind: z.enum(['hsn', 'sac']),
      code: z.string(),
      description: z.string(),
      defaultTaxRateId: z.string(),
    })
    .superRefine((values, ctx) => {
      const payload = toPayload(values, mode);
      const schema = mode === 'create' ? createHsnCodeBody : updateHsnCodeBody;
      const result = schema.safeParse(payload);
      if (!result.success) {
        for (const issue of result.error.issues) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: zodIssueToken(issue), path: issue.path });
        }
      }
      const digits = values.code.trim();
      if (/^\d+$/.test(digits) && !isValidCodeLength(values.kind, digits)) {
        const message = values.kind === 'sac' ? VALIDATION_CODES.SAC_LENGTH_INVALID : VALIDATION_CODES.HSN_LENGTH_INVALID;
        ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: ['code'] });
      }
    });
}
