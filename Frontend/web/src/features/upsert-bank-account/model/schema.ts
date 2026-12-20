import { createBankAccountBody, updateBankAccountBody } from '@books/shared';
import type { BankAccountResponse, CreateBankAccountBody, UpdateBankAccountBody } from '@books/shared';
import { z } from 'zod';

import { zodIssueToken } from '../../../shared/i18n/index.js';

export interface BankAccountFormValues {
  name: string;
  bankName: string;
  accountNumber: string;
  ifsc: string;
  branch: string;
}

export function blankBankAccountFormValues(): BankAccountFormValues {
  return { name: '', bankName: '', accountNumber: '', ifsc: '', branch: '' };
}

export function bankAccountToFormValues(bankAccount: BankAccountResponse): BankAccountFormValues {
  return {
    name: bankAccount.name,
    bankName: bankAccount.bankName ?? '',
    accountNumber: bankAccount.accountNumber,
    ifsc: bankAccount.ifsc,
    branch: bankAccount.branch ?? '',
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

function toPayload(values: BankAccountFormValues, mode: 'create' | 'edit'): Record<string, unknown> {
  return {
    name: values.name.trim(),
    bankName: emptyToAbsent(mode, values.bankName),
    accountNumber: values.accountNumber.trim(),
    ifsc: values.ifsc.trim().toUpperCase(),
    branch: emptyToAbsent(mode, values.branch),
  };
}

export function bankAccountCreatePayload(values: BankAccountFormValues): CreateBankAccountBody {
  return createBankAccountBody.parse(toPayload(values, 'create'));
}

export function bankAccountUpdatePayload(values: BankAccountFormValues): UpdateBankAccountBody {
  return updateBankAccountBody.parse(toPayload(values, 'edit'));
}

export function buildBankAccountFormSchema(mode: 'create' | 'edit') {
  return z
    .object({
      name: z.string(),
      bankName: z.string(),
      accountNumber: z.string(),
      ifsc: z.string(),
      branch: z.string(),
    })
    .superRefine((values, ctx) => {
      const payload = toPayload(values, mode);
      const schema = mode === 'create' ? createBankAccountBody : updateBankAccountBody;
      const result = schema.safeParse(payload);
      if (!result.success) {
        for (const issue of result.error.issues) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: zodIssueToken(issue), path: issue.path });
        }
      }
    });
}
