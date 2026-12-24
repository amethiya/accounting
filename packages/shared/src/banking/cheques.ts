import { z } from 'zod';

import { isoDateString } from '../inventory/kinds.js';
import { paginated, listQuery } from '../pagination.js';
import { moneyAmountString } from '../parser-contract.js';
import {
  bankingCounterpartyKind,
  bankingDocStatus,
  bankingDocType,
  bankingExpectedVersion,
  bankingNameRef,
  bankingReviewHead,
  chequeRegisterStatus,
} from './common.js';

/**
 * Cheque contract (T-1601; behaviour in T-1603 and T-1606). A cheque lives on its banking document (D7);
 * the register is a view over those rows and its status is derived, never stored.
 */

export const chequeNumber = z.string().regex(/^[0-9]{1,10}$/);

/** The cheque block of a receipt, payment or contra body. */
export const chequeInput = z
  .object({
    number: chequeNumber,
    date: isoDateString,
    bank: z.string().trim().min(1).max(100).optional(),
  })
  .strict();
export type ChequeInput = z.infer<typeof chequeInput>;

export const chequeRegisterRow = z.object({
  documentId: z.string().uuid(),
  docType: bankingDocType,
  documentNumber: z.string().nullable(),
  documentStatus: bankingDocStatus,
  direction: z.enum(['received', 'issued']),
  chequeNumber: z.string(),
  chequeDate: z.string(),
  chequeBank: z.string().nullable(),
  amount: z.string(),
  counterparty: z.object({ kind: bankingCounterpartyKind, id: z.string().uuid(), name: z.string() }).nullable(),
  bankLedger: bankingNameRef,
  registerStatus: chequeRegisterStatus,
  presentedOn: z.string().nullable(),
  cleared: z.object({ matchId: z.string().uuid(), clearedOn: z.string() }).nullable(),
  bounce: z
    .object({
      on: z.string(),
      reason: z.string(),
      charges: z.string().nullable(),
      voucher: z.object({ id: z.string().uuid(), number: z.string() }),
    })
    .nullable(),
  review: bankingReviewHead,
  version: z.number().int(),
});
export type ChequeRegisterRow = z.infer<typeof chequeRegisterRow>;

const csvStatuses = z
  .union([chequeRegisterStatus, z.array(chequeRegisterStatus)])
  .transform((v) => (Array.isArray(v) ? v : [v]));

export const chequeListQuery = listQuery.omit({ sort: true }).extend({
  direction: z.enum(['received', 'issued']).optional(),
  status: csvStatuses.optional(),
  bankLedgerId: z.string().uuid().optional(),
  partyId: z.string().uuid().optional(),
  from: isoDateString.optional(),
  to: isoDateString.optional(),
  sort: z.enum(['chequeDate', 'amount', 'number']).default('chequeDate'),
  order: z.enum(['asc', 'desc']).default('desc'),
});
export type ChequeListQuery = z.infer<typeof chequeListQuery>;

export const chequeListResponse = paginated(chequeRegisterRow).extend({
  counts: z.record(chequeRegisterStatus, z.number().int()),
});
export type ChequeListResponse = z.infer<typeof chequeListResponse>;

export const markPresentedBody = z
  .object({ expectedVersion: bankingExpectedVersion, presentedOn: isoDateString.nullable() })
  .strict();
export type MarkPresentedBody = z.infer<typeof markPresentedBody>;

/** Bounce charges: an amount and the ledger they are debited to (T-1606 D4). */
export const bounceCharges = z.object({ amount: moneyAmountString, ledgerId: z.string().uuid() }).strict();

/** Bounce (T-1606 D4, Q-BNK-06 A): charges are optional. */
export const bounceChequeBody = z
  .object({
    expectedVersion: bankingExpectedVersion,
    bouncedOn: isoDateString,
    reason: z.string().trim().min(1).max(200),
    charges: bounceCharges.optional(),
    /** Must be `true`; optional in the schema so a missing value reaches the controller, which answers REVIEW_NOT_CONFIRMED (T-4206 D4). */
    confirmed: z.boolean().optional(),
  })
  .strict();
export type BounceChequeBody = z.infer<typeof bounceChequeBody>;

export const bouncePreviewBody = z.object({ bouncedOn: isoDateString, charges: bounceCharges.optional() }).strict();
export type BouncePreviewBody = z.infer<typeof bouncePreviewBody>;
