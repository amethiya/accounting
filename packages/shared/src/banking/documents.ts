import { z } from 'zod';

import { isoDateString } from '../inventory/kinds.js';
import { listQuery, paginated } from '../pagination.js';
import { moneyAmountString } from '../parser-contract.js';
import { allocationInput, allocationView, releasedAllocationView } from './allocations.js';
import { chequeInput, chequeRegisterRow } from './cheques.js';
import {
  allocationTargetType,
  BANKING_MAX_ALLOCATIONS,
  bankingCounterpartyKind,
  bankingDocStatus,
  bankingDocType,
  bankingExpectedVersion,
  bankingInstrument,
  bankingIssues,
  bankingIssue,
  bankingNameRef,
  bankingOrigin,
  bankingReviewHead,
  chequeRegisterStatus,
} from './common.js';
import { reviewState } from '../review/engine.js';

/**
 * Banking document bodies and views (T-1603 and T-1604 endpoint tables, written here once so the web
 * contract is fixed). A receipt debits the cash/bank ledger and credits the counterparty; a payment the
 * reverse; a contra moves money between two cash/bank ledgers (D1).
 */

export const bankingCounterparty = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('party'), partyId: z.string().uuid() }).strict(),
  z.object({ kind: z.literal('ledger'), ledgerId: z.string().uuid() }).strict(),
]);
export type BankingCounterpartyInput = z.infer<typeof bankingCounterparty>;

const optionalText = (max: number) => z.string().trim().min(1).max(max).optional();

const receiptPaymentShape = {
  date: isoDateString,
  cashBankLedgerId: z.string().uuid(),
  counterparty: bankingCounterparty,
  amount: moneyAmountString,
  instrument: bankingInstrument,
  instrumentReference: optionalText(40),
  cheque: chequeInput.optional(),
  reference: optionalText(60),
  narration: optionalText(1000),
  allocations: z.array(allocationInput).max(BANKING_MAX_ALLOCATIONS).optional(),
};

/** The cross-field rules of a receipt or payment body (cheque block with a cheque only, allocations with a party only, no duplicate target). */
function refineReceiptPayment(
  v: { instrument: string; cheque?: unknown; counterparty: { kind: string }; allocations?: { targetType: string; targetId: string }[] | undefined },
  ctx: z.RefinementCtx,
): void {
  if ((v.instrument === 'cheque') !== (v.cheque !== undefined)) {
    ctx.addIssue({ code: 'custom', path: ['cheque'], message: 'REQUIRED_WITH_CHEQUE_ONLY' });
  }
  if (v.allocations && v.allocations.length > 0 && v.counterparty.kind !== 'party') {
    ctx.addIssue({ code: 'custom', path: ['allocations'], message: 'NOT_ALLOWED' });
  }
  const seen = new Set<string>();
  (v.allocations ?? []).forEach((a, i) => {
    const key = `${a.targetType}:${a.targetId}`;
    if (seen.has(key)) ctx.addIssue({ code: 'custom', path: ['allocations', i, 'targetId'], message: 'DUPLICATE' });
    seen.add(key);
  });
}

/** Body of a receipt or a payment (create and update; update adds `expectedVersion`, `post`, `confirmed`). */
export const receiptPaymentBody = z.object(receiptPaymentShape).strict().superRefine(refineReceiptPayment);
export type ReceiptPaymentBody = z.infer<typeof receiptPaymentBody>;

export const contraInstrument = z.enum(['cash', 'cheque', 'bank_transfer', 'other']);

const contraShape = {
  date: isoDateString,
  fromLedgerId: z.string().uuid(),
  toLedgerId: z.string().uuid(),
  amount: moneyAmountString,
  instrument: contraInstrument,
  instrumentReference: optionalText(40),
  cheque: chequeInput.optional(),
  reference: optionalText(60),
  narration: optionalText(1000),
};

/**
 * Cross-field rule of a contra body: a cheque block with a cheque only. "From equals to" is NOT a schema rule: the
 * service answers `422 BANKING_CONTRA_LEDGERS_INVALID { reason: 'same' }` (T-1604 D1, AC2), not a 400.
 */
function refineContra(v: { instrument: string; cheque?: unknown }, ctx: z.RefinementCtx): void {
  if ((v.instrument === 'cheque') !== (v.cheque !== undefined)) {
    ctx.addIssue({ code: 'custom', path: ['cheque'], message: 'REQUIRED_WITH_CHEQUE_ONLY' });
  }
}

export const contraBody = z.object(contraShape).strict().superRefine(refineContra);
export type ContraBody = z.infer<typeof contraBody>;

/** `POST /banking/contras` (T-1604 #3): the body plus the optional direct post. */
export const createContraBody = z
  .object({ ...contraShape, post: z.boolean().optional(), confirmed: z.boolean().optional() })
  .strict()
  .superRefine(refineContra);
export type CreateContraBody = z.infer<typeof createContraBody>;

/** `PUT /banking/contras/:id` (T-1604 #4): the full body again at the version the caller saw. */
export const updateContraBody = z
  .object({ ...contraShape, expectedVersion: bankingExpectedVersion, post: z.boolean().optional(), confirmed: z.boolean().optional() })
  .strict()
  .superRefine(refineContra);
export type UpdateContraBody = z.infer<typeof updateContraBody>;

// ----------------------------------------------------------------- lifecycle bodies

/** Update adds the optimistic version and the optional save-and-post (T-1603 #5). */
export const receiptPaymentUpdateBody = z
  .object({ expectedVersion: bankingExpectedVersion, post: z.boolean().optional(), confirmed: z.boolean().optional() })
  .strict();
export type ReceiptPaymentLifecycle = z.infer<typeof receiptPaymentUpdateBody>;

/** `POST /banking/:type` (T-1603 #4): the body plus the optional direct post. */
export const createReceiptPaymentBody = z
  .object({ ...receiptPaymentShape, post: z.boolean().optional(), confirmed: z.boolean().optional() })
  .strict()
  .superRefine(refineReceiptPayment);
export type CreateReceiptPaymentBody = z.infer<typeof createReceiptPaymentBody>;

/** `PUT /banking/:type/:id` (T-1603 #5): the full body again at the version the caller saw. */
export const updateReceiptPaymentBody = z
  .object({ ...receiptPaymentShape, expectedVersion: bankingExpectedVersion, post: z.boolean().optional(), confirmed: z.boolean().optional() })
  .strict()
  .superRefine(refineReceiptPayment);
export type UpdateReceiptPaymentBody = z.infer<typeof updateReceiptPaymentBody>;

/** `PUT /banking/:type/:id/allocations` (T-1603 #9, D7): the whole new allocation set of a posted document. */
export const reallocateBody = z
  .object({ expectedVersion: bankingExpectedVersion, allocations: z.array(allocationInput).max(BANKING_MAX_ALLOCATIONS) })
  .strict()
  .superRefine((v, ctx) => {
    const seen = new Set<string>();
    v.allocations.forEach((a, i) => {
      const key = `${a.targetType}:${a.targetId}`;
      if (seen.has(key)) ctx.addIssue({ code: 'custom', path: ['allocations', i, 'targetId'], message: 'DUPLICATE' });
      seen.add(key);
    });
  });
export type ReallocateBody = z.infer<typeof reallocateBody>;

export const bankingPostBody = z.object({ expectedVersion: bankingExpectedVersion, confirmed: z.literal(true) }).strict();
export type BankingPostBody = z.infer<typeof bankingPostBody>;

export const bankingVoidBody = z
  .object({ expectedVersion: bankingExpectedVersion, reason: z.string().trim().min(1).max(500) })
  .strict();
export type BankingVoidBody = z.infer<typeof bankingVoidBody>;

export const bankingExpectedVersionBody = z.object({ expectedVersion: bankingExpectedVersion }).strict();
export type BankingExpectedVersionBody = z.infer<typeof bankingExpectedVersionBody>;

export const bankingIdParams = z.object({ id: z.string().uuid() });
export const bankingTypeParams = z.object({ type: z.enum(['receipts', 'payments']) });

// ----------------------------------------------------------------- list query

const booleanQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

/** `sort` is a field name here, not `field:dir`. */
export const bankingListQuery = listQuery.omit({ sort: true }).extend({
  status: bankingDocStatus.optional(),
  reviewState: reviewState.optional(),
  partyId: z.string().uuid().optional(),
  counterpartyLedgerId: z.string().uuid().optional(),
  cashBankLedgerId: z.string().uuid().optional(),
  instrument: bankingInstrument.optional(),
  origin: bankingOrigin.optional(),
  onAccount: booleanQuery.optional(),
  from: isoDateString.optional(),
  to: isoDateString.optional(),
  sort: z.enum(['date', 'number', 'amount']).default('date'),
  order: z.enum(['asc', 'desc']).default('desc'),
});
export type BankingListQuery = z.infer<typeof bankingListQuery>;

/** Contra list (T-1604 #1): `ledgerId` matches either side. */
export const contraListQuery = listQuery.omit({ sort: true }).extend({
  status: bankingDocStatus.optional(),
  reviewState: reviewState.optional(),
  ledgerId: z.string().uuid().optional(),
  instrument: contraInstrument.optional(),
  from: isoDateString.optional(),
  to: isoDateString.optional(),
  sort: z.enum(['date', 'number', 'amount']).default('date'),
  order: z.enum(['asc', 'desc']).default('desc'),
});
export type ContraListQuery = z.infer<typeof contraListQuery>;

// ----------------------------------------------------------------- views

export const bankingCounterpartyView = z.object({ kind: bankingCounterpartyKind, id: z.string().uuid(), name: z.string() });

export const bankingChequeView = z.object({
  number: z.string(),
  date: z.string(),
  bank: z.string().nullable(),
  registerStatus: chequeRegisterStatus,
});

export const bankingUserRef = z.object({ id: z.string().uuid(), name: z.string() });

export const bankingDocumentSummary = z.object({
  id: z.string().uuid(),
  docType: bankingDocType,
  number: z.string().nullable(),
  date: z.string(),
  status: bankingDocStatus,
  origin: bankingOrigin,
  cashBankLedger: bankingNameRef,
  counterparty: bankingCounterpartyView.nullable(),
  amount: z.string(),
  allocatedTotal: z.string(),
  onAccountAmount: z.string(),
  /** receipt, party, on account above zero, and the document is a draft or posted. */
  advanceFlag: z.boolean(),
  instrument: bankingInstrument,
  instrumentReference: z.string().nullable(),
  cheque: bankingChequeView.nullable(),
  createdBy: bankingUserRef,
  createdAt: z.string(),
  postedAt: z.string().nullable(),
  review: bankingReviewHead,
});
export type BankingDocumentSummary = z.infer<typeof bankingDocumentSummary>;

export const bankingDocumentDetail = bankingDocumentSummary.extend({
  version: z.number().int(),
  reference: z.string().nullable(),
  narration: z.string().nullable(),
  allocations: z.array(allocationView),
  /** Posted documents only, newest first, last 50. */
  releasedAllocations: z.array(releasedAllocationView),
  issues: bankingIssues,
  voucher: z.object({ id: z.string().uuid(), number: z.string(), type: z.string() }).nullable(),
  /** Only for a caller holding `banking.approve`; the VoucherPreview shape from the review engine. */
  voucherPreview: z.unknown().nullable(),
  contraTo: bankingNameRef.nullable(),
  bounce: z
    .object({
      on: z.string(),
      reason: z.string(),
      charges: z.string().nullable(),
      chargesLedger: bankingNameRef.nullable(),
      voucher: z.object({ id: z.string().uuid(), number: z.string() }),
    })
    .nullable(),
  statementTxnId: z.string().uuid().nullable(),
  reconciled: z.object({ matchId: z.string().uuid(), clearedOn: z.string() }).nullable(),
  voidReason: z.string().nullable(),
});
export type BankingDocumentDetail = z.infer<typeof bankingDocumentDetail>;

export const bankingWriteResponse = z.object({ document: bankingDocumentDetail, warnings: z.array(bankingIssue) });
export type BankingWriteResponse = z.infer<typeof bankingWriteResponse>;

export const bankingListResponse = paginated(bankingDocumentSummary);
export type BankingListResponse = z.infer<typeof bankingListResponse>;

// ----------------------------------------------------------------- defaults (T-1603 D8)

export const bankingCashBankLedgerView = z.object({
  id: z.string().uuid(),
  name: z.string(),
  kind: z.enum(['cash', 'bank']),
  bankAccount: z.object({ id: z.string().uuid(), name: z.string(), accountNumberLast4: z.string() }).nullable(),
});

export const bankingDefaultsView = z.object({
  cashBankLedgers: z.array(bankingCashBankLedgerView),
  defaultReceiptLedger: bankingNameRef.nullable(),
  defaultPaymentLedger: bankingNameRef.nullable(),
  counterpartyLedgers: z.array(z.object({ id: z.string().uuid(), name: z.string(), group: bankingNameRef })),
});
export type BankingDefaultsView = z.infer<typeof bankingDefaultsView>;

export const bankingDiscardResponse = z.object({ document: bankingDocumentDetail });

// ----------------------------------------------------------------- cheque bounce (T-1606)

/** #3: what the bounce would post and which invoices or bills it opens again. `voucherPreview` is the review engine's VoucherPreview shape. */
export const bounceChequePreviewResponse = z.object({
  voucherPreview: z.unknown(),
  releasedAllocations: z.array(
    z.object({ targetType: allocationTargetType, number: z.string(), amount: z.string(), balanceAfter: z.string() }),
  ),
});
export type BounceChequePreviewResponse = z.infer<typeof bounceChequePreviewResponse>;

/** #4: the bounced register row and the document as it now stands. */
export const bounceChequeResponse = z.object({ cheque: chequeRegisterRow, document: bankingDocumentDetail });
export type BounceChequeResponse = z.infer<typeof bounceChequeResponse>;
