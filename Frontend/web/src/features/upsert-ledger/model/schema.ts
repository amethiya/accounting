import { createLedgerBody, updateLedgerBody } from '@books/shared';
import type { CreateLedgerBody, DrCr, LedgerResponse, UpdateLedgerBody } from '@books/shared';
import { z } from 'zod';

import { zodIssueToken } from '../../../shared/i18n/index.js';

export interface LedgerFormValues {
  name: string;
  code: string;
  groupId: string;
  openingBalance: string;
  openingDrCr: DrCr;
  /** Only meaningful under an expense group; the form clears it when the group is not one (T-1728 D7). */
  isNonCashExpense: boolean;
  alias: string;
}

export function blankLedgerFormValues(defaultGroupId = ''): LedgerFormValues {
  return { name: '', code: '', groupId: defaultGroupId, openingBalance: '0.00', openingDrCr: 'dr', isNonCashExpense: false, alias: '' };
}

export function ledgerToFormValues(ledger: LedgerResponse): LedgerFormValues {
  return {
    name: ledger.name,
    code: ledger.code ?? '',
    groupId: ledger.groupId,
    openingBalance: ledger.openingBalance,
    openingDrCr: ledger.openingDrCr,
    isNonCashExpense: ledger.isNonCashExpense,
    alias: ledger.alias ?? '',
  };
}

function toPayload(values: LedgerFormValues, mode: 'create' | 'edit'): Record<string, unknown> {
  const code = values.code.trim();
  const alias = values.alias.trim();
  return {
    name: values.name.trim(),
    code: code === '' ? (mode === 'create' ? undefined : null) : code,
    groupId: values.groupId,
    openingBalance: values.openingBalance,
    openingDrCr: values.openingDrCr,
    isNonCashExpense: values.isNonCashExpense,
    alias: alias === '' ? (mode === 'create' ? undefined : null) : alias,
  };
}

export function ledgerCreatePayload(values: LedgerFormValues): CreateLedgerBody {
  return createLedgerBody.parse(toPayload(values, 'create'));
}

export function ledgerUpdatePayload(values: LedgerFormValues): UpdateLedgerBody {
  return updateLedgerBody.parse(toPayload(values, 'edit'));
}

export function buildLedgerFormSchema(mode: 'create' | 'edit') {
  return z
    .object({
      name: z.string(),
      code: z.string(),
      groupId: z.string(),
      openingBalance: z.string(),
      openingDrCr: z.enum(['dr', 'cr']),
      isNonCashExpense: z.boolean(),
      alias: z.string(),
    })
    .superRefine((values, ctx) => {
      const payload = toPayload(values, mode);
      const schema = mode === 'create' ? createLedgerBody : updateLedgerBody;
      const result = schema.safeParse(payload);
      if (!result.success) {
        for (const issue of result.error.issues) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: zodIssueToken(issue), path: issue.path });
        }
      }
    });
}
