import { z } from 'zod';

import { creditNoteKind, expectedVersion, salesDocumentListQuery, salesDocumentSummary, salesWriteResponse } from './common.js';
import { settleAmountString, settlePrefill } from '../documents/settle-split.js';
import { isoDateString, quantityString, unitCostString } from '../inventory/kinds.js';
import { lotPicks } from '../inventory/lots.js';
import { unsignedRateString } from '../masters/common.js';
import { paginated } from '../pagination.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * Credit notes (T-1305). Every credit note starts from a posted invoice; each
 * line points at an invoice line. A `return` credits quantity (and moves stock
 * back in); an `adjustment` credits a taxable amount only (a value line).
 */
export const creditNoteLineInput = z
  .object({
    sourceLineId: z.string().uuid(),
    /** `return` credit notes. */
    quantity: quantityString.optional(),
    /** Free goods coming back too, in the line's unit. */
    freeQuantity: unsignedRateString.optional(),
    /** `adjustment` credit notes: the taxable amount to credit. */
    amount: unitCostString.optional(),
    description: z.string().trim().max(500, VALIDATION_CODES.TOO_LONG).nullish(),
    godownId: z.string().uuid().nullish(),
    /** `return` notes: the batches or serial numbers going back. */
    lots: lotPicks.optional(),
  })
  .strict();
export type CreditNoteLineInput = z.infer<typeof creditNoteLineInput>;

export const creditNoteBody = z
  .object({
    date: isoDateString,
    kind: creditNoteKind,
    reason: z.string().trim().max(500, VALIDATION_CODES.TOO_LONG).nullish(),
    notes: z.string().trim().max(2000, VALIDATION_CODES.TOO_LONG).nullish(),
    lines: z.array(creditNoteLineInput).min(1, VALIDATION_CODES.TOO_FEW).max(500, VALIDATION_CODES.TOO_MANY),
  })
  .strict();
export type CreditNoteBody = z.infer<typeof creditNoteBody>;

export const updateCreditNoteBody = creditNoteBody.extend({ expectedVersion });
export type UpdateCreditNoteBody = z.infer<typeof updateCreditNoteBody>;

/** `POST /sales/invoices/:id/credit-note`: the server prefills the lines from the invoice. */
export const createCreditNoteBody = z
  .object({
    kind: creditNoteKind,
    /** T-4204: short payment (kasar). Adjustment only: the gross amount to credit, split across the invoice lines. */
    settleAmount: settleAmountString.optional(),
    reason: z.string().trim().max(500, VALIDATION_CODES.TOO_LONG).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.settleAmount !== undefined && v.kind !== 'adjustment') {
      ctx.addIssue({ code: 'custom', path: ['settleAmount'], message: VALIDATION_CODES.NOT_ALLOWED });
    }
  });
export type CreateCreditNoteBody = z.infer<typeof createCreditNoteBody>;

/** The create response: the draft, plus how closely the settle amount was met (null without `settleAmount`). */
export const createCreditNoteResponse = salesWriteResponse.extend({ prefill: settlePrefill });
export type CreateCreditNoteResponse = z.infer<typeof createCreditNoteResponse>;

export const creditNoteListQuery = salesDocumentListQuery.extend({
  kind: creditNoteKind.optional(),
  invoiceId: z.string().uuid().optional(),
});
export type CreditNoteListQuery = z.infer<typeof creditNoteListQuery>;

export const salesCreditNoteListResponse = paginated(salesDocumentSummary);
