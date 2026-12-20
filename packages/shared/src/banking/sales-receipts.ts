import { z } from 'zod';

import { isoDateString } from '../inventory/kinds.js';
import { listQuery } from '../pagination.js';
import { moneyAmountString } from '../parser-contract.js';
import { allocationInput, openItem } from './allocations.js';
import { chequeInput } from './cheques.js';
import { BANKING_MAX_ALLOCATIONS, bankingDocStatus, bankingExpectedVersion, bankingInstrument, bankingNameRef } from './common.js';
import { bankingCashBankLedgerView, bankingCounterparty } from './documents.js';
import { reviewState } from '../review/engine.js';

/**
 * T-1603 D11: the Sales User's receipt-against-invoice routes (`/banking/invoice-receipts`). The body is the receipt
 * body without `post` and `confirmed`: these routes never post. The cross-field rules that belong to the sales route
 * (customer party, invoices only, fully allocated) are answered by the service as `BANKING_SALES_RECEIPT_RULES`.
 */

export const SALES_RECEIPT_RULE_REASONS = ['not_customer', 'ledger_counterparty', 'not_invoice', 'not_fully_allocated'] as const;
export type SalesReceiptRuleReason = (typeof SALES_RECEIPT_RULE_REASONS)[number];

const optionalText = (max: number) => z.string().trim().min(1).max(max).optional();

const salesReceiptShape = {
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

function refine(
  v: { instrument: string; cheque?: unknown; counterparty: { kind: string }; allocations?: { targetType: string; targetId: string }[] | undefined },
  ctx: z.RefinementCtx,
): void {
  if ((v.instrument === 'cheque') !== (v.cheque !== undefined)) ctx.addIssue({ code: 'custom', path: ['cheque'], message: 'REQUIRED_WITH_CHEQUE_ONLY' });
  if (v.allocations && v.allocations.length > 0 && v.counterparty.kind !== 'party') ctx.addIssue({ code: 'custom', path: ['allocations'], message: 'NOT_ALLOWED' });
  const seen = new Set<string>();
  (v.allocations ?? []).forEach((a, i) => {
    const key = `${a.targetType}:${a.targetId}`;
    if (seen.has(key)) ctx.addIssue({ code: 'custom', path: ['allocations', i, 'targetId'], message: 'DUPLICATE' });
    seen.add(key);
  });
}

export const createSalesReceiptBody = z.object(salesReceiptShape).strict().superRefine(refine);
export type CreateSalesReceiptBody = z.infer<typeof createSalesReceiptBody>;

export const updateSalesReceiptBody = z.object({ ...salesReceiptShape, expectedVersion: bankingExpectedVersion }).strict().superRefine(refine);
export type UpdateSalesReceiptBody = z.infer<typeof updateSalesReceiptBody>;

/** `GET /banking/invoice-receipts` (#12): the subset of the banking list query. */
export const salesReceiptListQuery = listQuery.omit({ sort: true }).extend({
  status: bankingDocStatus.optional(),
  reviewState: reviewState.optional(),
  from: isoDateString.optional(),
  to: isoDateString.optional(),
});
export type SalesReceiptListQuery = z.infer<typeof salesReceiptListQuery>;

/** `GET /banking/invoice-receipts/defaults` (#10). */
export const salesReceiptDefaultsView = z.object({
  cashBankLedgers: z.array(bankingCashBankLedgerView),
  defaultReceiptLedger: bankingNameRef.nullable(),
});
export type SalesReceiptDefaultsView = z.infer<typeof salesReceiptDefaultsView>;

/** `GET /banking/invoice-receipts/open-invoices?partyId` (#11): sales invoices with a balance above zero only. */
export const salesOpenInvoicesQuery = z.object({ partyId: z.string().uuid() }).strict();
export type SalesOpenInvoicesQuery = z.infer<typeof salesOpenInvoicesQuery>;

export const salesOpenInvoicesResponse = z.object({
  party: z.object({ id: z.string().uuid(), name: z.string(), type: z.string() }),
  items: z.array(openItem),
});
export type SalesOpenInvoicesResponse = z.infer<typeof salesOpenInvoicesResponse>;
