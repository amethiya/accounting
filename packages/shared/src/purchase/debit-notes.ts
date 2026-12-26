import { z } from 'zod';

import { settleAmountString, settlePrefill } from '../documents/settle-split.js';
import { isoDateString, quantityString, unitCostString } from '../inventory/kinds.js';
import { lotPicks } from '../inventory/lots.js';
import { unsignedRateString } from '../masters/common.js';
import { paginated } from '../pagination.js';
import { expectedVersion } from '../sales/common.js';
import { VALIDATION_CODES } from '../validation-codes.js';
import { debitNoteKind, purchaseDocumentListQuery, purchaseDocumentSummary, purchaseWriteResponse } from './common.js';

/**
 * Debit notes (T-1405). Every debit note starts from a posted bill; each line points at a bill
 * line. A `return` debits quantity (and moves stock out); an `adjustment` debits a taxable amount
 * only (a value line).
 */
export const debitNoteLineInput = z
  .object({
    sourceLineId: z.string().uuid(),
    /** `return` debit notes. */
    quantity: quantityString.optional(),
    /** Free goods coming back too, in the line's unit. */
    freeQuantity: unsignedRateString.optional(),
    /** `adjustment` debit notes: the taxable amount to debit. */
    amount: unitCostString.optional(),
    description: z.string().trim().max(500, VALIDATION_CODES.TOO_LONG).nullish(),
    godownId: z.string().uuid().nullish(),
    /** `return` notes: the batches or serial numbers going back. */
    lots: lotPicks.optional(),
  })
  .strict();
export type DebitNoteLineInput = z.infer<typeof debitNoteLineInput>;

export const debitNoteBody = z
  .object({
    date: isoDateString,
    kind: debitNoteKind,
    reason: z.string().trim().max(500, VALIDATION_CODES.TOO_LONG).nullish(),
    notes: z.string().trim().max(2000, VALIDATION_CODES.TOO_LONG).nullish(),
    lines: z.array(debitNoteLineInput).min(1, VALIDATION_CODES.TOO_FEW).max(500, VALIDATION_CODES.TOO_MANY),
  })
  .strict();
export type DebitNoteBody = z.infer<typeof debitNoteBody>;

export const updateDebitNoteBody = debitNoteBody.extend({ expectedVersion });
export type UpdateDebitNoteBody = z.infer<typeof updateDebitNoteBody>;

/** `POST /purchase/bills/:id/debit-note`: the server prefills the lines from the bill. */
export const createDebitNoteBody = z
  .object({
    kind: debitNoteKind,
    /** T-4204: short payment (kasar). Adjustment only: the gross amount to debit, split across the bill lines. */
    settleAmount: settleAmountString.optional(),
    reason: z.string().trim().max(500, VALIDATION_CODES.TOO_LONG).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.settleAmount !== undefined && v.kind !== 'adjustment') {
      ctx.addIssue({ code: 'custom', path: ['settleAmount'], message: VALIDATION_CODES.NOT_ALLOWED });
    }
  });
export type CreateDebitNoteBody = z.infer<typeof createDebitNoteBody>;

/** The create response: the draft, plus how closely the settle amount was met (null without `settleAmount`). */
export const createDebitNoteResponse = purchaseWriteResponse.extend({ prefill: settlePrefill });
export type CreateDebitNoteResponse = z.infer<typeof createDebitNoteResponse>;

export const debitNoteListQuery = purchaseDocumentListQuery.extend({
  kind: debitNoteKind.optional(),
  billId: z.string().uuid().optional(),
});
export type DebitNoteListQuery = z.infer<typeof debitNoteListQuery>;

export const purchaseDebitNoteListResponse = paginated(purchaseDocumentSummary);
