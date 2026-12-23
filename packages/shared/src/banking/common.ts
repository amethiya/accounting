import { z } from 'zod';

import { reviewHeadView } from '../review/engine.js';

/**
 * Banking vocabulary shared by every M8 contract (T-1601). Money crosses the wire as decimal strings,
 * never JSON numbers (HANDOFF section 9.7). The server computes every amount; a body carries inputs only.
 * Mirrors the enums of `0027_banking.sql`.
 */

export const bankingDocType = z.enum(['receipt', 'payment', 'contra']);
export type BankingDocType = z.infer<typeof bankingDocType>;

export const bankingDocStatus = z.enum(['draft', 'posted', 'bounced', 'discarded', 'voided']);
export type BankingDocStatus = z.infer<typeof bankingDocStatus>;

/** Where the document was entered: Banking, the Sales screen (T-1603 D11) or a statement line (T-1607 D9). */
export const bankingOrigin = z.enum(['banking', 'sales', 'statement']);
export type BankingOrigin = z.infer<typeof bankingOrigin>;

export const bankingInstrument = z.enum(['cash', 'cheque', 'bank_transfer', 'upi', 'card', 'other']);
export type BankingInstrument = z.infer<typeof bankingInstrument>;

export const bankingCounterpartyKind = z.enum(['party', 'ledger']);
export type BankingCounterpartyKind = z.infer<typeof bankingCounterpartyKind>;

export const allocationTargetType = z.enum(['sales_invoice', 'purchase_bill', 'expense']);
export type AllocationTargetType = z.infer<typeof allocationTargetType>;

/** `settle` reduces a balance owed in the normal direction; `refund` reduces a credit balance (Q-BNK-12 A). */
export const allocationEffect = z.enum(['settle', 'refund']);
export type AllocationEffect = z.infer<typeof allocationEffect>;

export const allocationReleaseReason = z.enum(['reallocated', 'discarded', 'voided', 'bounced']);
export type AllocationReleaseReason = z.infer<typeof allocationReleaseReason>;

export const settlementStatus = z.enum(['unpaid', 'partly_paid', 'paid', 'credit']);
export type SettlementStatus = z.infer<typeof settlementStatus>;

export const chequeRegisterStatus = z.enum(['post_dated', 'due', 'pending', 'presented', 'cleared', 'bounced', 'cancelled']);
export type ChequeRegisterStatus = z.infer<typeof chequeRegisterStatus>;

export const reconMatchMethod = z.enum(['auto', 'manual', 'manual_date']);
export type ReconMatchMethod = z.infer<typeof reconMatchMethod>;

export const reconEntryKind = z.enum(['book', 'statement']);

/** Voucher sources registered by the banking module (D3). */
export const BANKING_VOUCHER_SOURCE = 'banking_document';
export const BANKING_BOUNCE_VOUCHER_SOURCE = 'cheque_bounce';

/** Number series reused from manual vouchers (D2, Q-BNK-02 A): the number is the voucher's. */
export const BANKING_SERIES_KEYS = { receipt: 'voucher.receipt', payment: 'voucher.payment', contra: 'voucher.contra' } as const;

export const BANKING_MAX_ALLOCATIONS = 200;

/** Warning codes (not error reasons). Params: ADVANCE_NO_GST and ON_ACCOUNT { amount }; the others none or a number. */
export const BANKING_WARNING_CODES = [
  'BANKING_ADVANCE_NO_GST',
  'BANKING_ON_ACCOUNT',
  'BANKING_CASH_RECEIPT_LARGE',
  'BANKING_CHEQUE_DUPLICATE',
  'BANKING_ALLOCATION_PENDING_ELSEWHERE',
  'DATE_IN_FUTURE',
] as const;

/** A blocking problem or a warning: a code (an error reason or a warning code) and its params. */
export const bankingIssue = z.object({
  code: z.string(),
  params: z.record(z.union([z.string(), z.number()])).optional(),
  lineNo: z.number().int().optional(),
});
export type BankingIssue = z.infer<typeof bankingIssue>;

export const bankingIssues = z.object({ blocking: z.array(bankingIssue), warnings: z.array(bankingIssue) });
export type BankingIssues = z.infer<typeof bankingIssues>;

export const bankingNameRef = z.object({ id: z.string().uuid(), name: z.string() });
export const bankingReviewHead = reviewHeadView.nullable();
export const bankingExpectedVersion = z.number().int().min(1);
