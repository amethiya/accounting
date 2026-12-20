import { createLedgerGroupBody, updateLedgerGroupBody } from '@books/shared';
import type { CreateLedgerGroupBody, LedgerGroupResponse, LedgerNature, UpdateLedgerGroupBody } from '@books/shared';
import { z } from 'zod';

import { zodIssueToken } from '../../../shared/i18n/index.js';

export interface LedgerGroupFormValues {
  name: string;
  nature: LedgerNature;
  /** `''` means no parent (a root group). */
  parentId: string;
}

export function blankLedgerGroupFormValues(): LedgerGroupFormValues {
  return { name: '', nature: 'asset', parentId: '' };
}

export function ledgerGroupToFormValues(group: LedgerGroupResponse): LedgerGroupFormValues {
  return { name: group.name, nature: group.nature, parentId: group.parentId ?? '' };
}

function toPayload(values: LedgerGroupFormValues, mode: 'create' | 'edit'): Record<string, unknown> {
  return {
    name: values.name.trim(),
    nature: values.nature,
    parentId: values.parentId === '' ? (mode === 'create' ? undefined : null) : values.parentId,
  };
}

export function ledgerGroupCreatePayload(values: LedgerGroupFormValues): CreateLedgerGroupBody {
  return createLedgerGroupBody.parse(toPayload(values, 'create'));
}

export function ledgerGroupUpdatePayload(values: LedgerGroupFormValues): UpdateLedgerGroupBody {
  return updateLedgerGroupBody.parse(toPayload(values, 'edit'));
}

/** Mirrors `createLedgerGroupBody`/`updateLedgerGroupBody`. The cycle rule (a group can't be its own or a descendant's parent) is enforced by the parent `Combobox`'s option list, not here — the same-nature/cycle checks the server still runs land on the banner via `applyApiError` on a 409. */
export function buildLedgerGroupFormSchema(mode: 'create' | 'edit') {
  return z
    .object({
      name: z.string(),
      nature: z.enum(['asset', 'liability', 'income', 'expense']),
      parentId: z.string(),
    })
    .superRefine((values, ctx) => {
      const payload = toPayload(values, mode);
      const schema = mode === 'create' ? createLedgerGroupBody : updateLedgerGroupBody;
      const result = schema.safeParse(payload);
      if (!result.success) {
        for (const issue of result.error.issues) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: zodIssueToken(issue), path: issue.path });
        }
      }
    });
}
