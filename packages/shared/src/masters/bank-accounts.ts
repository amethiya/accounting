import { z } from 'zod';

import { masterBaseFields, masterListQuery } from './common.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/** No extra filters for this resource (per the ticket's per-resource filter table) — the shared query shape, re-exported under this resource's own name for `masters.routes.ts`'s `listQuerySchema`. */
export const listBankAccountsQuery = masterListQuery;
export type ListBankAccountsQuery = z.infer<typeof listBankAccountsQuery>;

/** The published IFSC format — a zero in position 5. Format only, no bank-directory lookup. */
export const ifscShape = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, VALIDATION_CODES.IFSC_INVALID);

/** 9 to 18 digits, as Indian banks issue them. Spaces and dashes are how people copy them, so they are taken out. */
export const accountNumberShape = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .pipe(z.string().min(1).regex(/^\d{9,18}$/, VALIDATION_CODES.ACCOUNT_NUMBER_INVALID));

export const bankAccountResponse = z.object({
  ...masterBaseFields,
  name: z.string(),
  bankName: z.string().nullable(),
  accountNumber: z.string(),
  ifsc: z.string(),
  branch: z.string().nullable(),
  /** Always set — every bank account gets a control ledger auto-created at creation, never client-supplied (T-0301). */
  ledgerId: z.string().uuid().nullable(),
});
export type BankAccountResponse = z.infer<typeof bankAccountResponse>;

/** `ledgerId` is NOT a field — the service creates a ledger under *Bank Accounts* and links it, same pattern as `parties` (T-0301). */
export const createBankAccountBody = z.object({
  name: z.string().trim().min(1),
  bankName: z.string().trim().min(1).optional(),
  accountNumber: accountNumberShape,
  ifsc: ifscShape,
  branch: z.string().trim().min(1).optional(),
});
export type CreateBankAccountBody = z.infer<typeof createBankAccountBody>;

/** `.strict()` so sending `status` (or any other unknown field) here is a real `400 VALIDATION_FAILED`, not a silent no-op. */
export const updateBankAccountBody = z
  .object({
    name: z.string().trim().min(1).optional(),
    bankName: z.string().trim().min(1).nullable().optional(),
    accountNumber: accountNumberShape.optional(),
    ifsc: ifscShape.optional(),
    branch: z.string().trim().min(1).nullable().optional(),
  })
  .strict();
export type UpdateBankAccountBody = z.infer<typeof updateBankAccountBody>;
