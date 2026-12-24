import type { DebitNoteBody, ReviewDocumentType } from '@books/shared';

import * as debitRepo from './purchase.debit-notes.repository.js';
import * as debitNotes from './purchase.debit-notes.service.js';
import * as repo from './purchase.documents.repository.js';
import { registerPurchaseReviewType, type PurchaseSnapshotExtension } from './purchase.review-adapter.js';
import type { PurchaseCtx } from './purchase.types.js';
import * as reviewService from '../review/review.service.js';

/**
 * T-1405 D8: the debit-note review adapter, built by the T-1403 factory. Numbered on submit (Q-PUR-18 A),
 * `onApproved` posts through the debit-note service (the single posting path), a discarded numbered note
 * is voided. The snapshot adds the original bill, the kind and the reason, and a "bill line" column; a
 * debit note has no supplier bill number, due date or supplier-bill total. Validation runs in `post`
 * mode (the factory), which locks the bill first, so an over-debit blocks a submit.
 */

const L = 'review.debit_note';

async function snapshotExtension(ctx: PurchaseCtx, header: repo.HeaderRow, lines: repo.LineRow[]): Promise<PurchaseSnapshotExtension> {
  const bill = header.originalBillId ? await repo.findHeader(ctx.client, ctx.companyId, header.originalBillId) : null;
  const numbers = await debitRepo.lineNumbers(
    ctx.client,
    ctx.companyId,
    lines.map((l) => l.sourceLineId).filter((x): x is string => !!x),
  );
  const billDisplay = bill ? [bill.number, bill.supplierBillNumber ? `(${bill.supplierBillNumber})` : null].filter((x): x is string => !!x).join(' ') : null;
  return {
    omitFields: ['supplierBillNumber', 'supplierBillDate', 'dueDate', 'supplierBillTotal'],
    fields: [
      { key: 'originalBill', labelKey: `${L}.field.originalBill`, kind: 'ref', value: header.originalBillId, display: billDisplay },
      { key: 'kind', labelKey: `${L}.field.kind`, kind: 'enum', value: header.debitNoteKind, display: null },
      { key: 'reason', labelKey: `${L}.field.reason`, kind: 'text', value: header.reason, display: null },
    ],
    columns: [{ key: 'billLine', labelKey: `${L}.column.billLine`, kind: 'text' }],
    cells: new Map(
      lines.map((l) => [l.lineNo, { billLine: { value: l.sourceLineId && numbers.has(l.sourceLineId) ? `#${numbers.get(l.sourceLineId)}` : null, display: null } }]),
    ),
  };
}

export const debitNoteAdapter = registerPurchaseReviewType('debit_note', debitNotes.DEBIT_NOTE_SPEC, {
  numbering: 'on_submit',
  post: debitNotes.post,
  snapshotExtension,
});

/**
 * Edit a DRAFT debit note. Without a review item (never submitted) it is a plain edit. With one, the
 * engine decides who may edit in which state and the edit is recorded with before and after snapshots
 * (the T-1403 `updateDraft` pattern, for the debit-note save).
 */
export async function updateDraft(ctx: PurchaseCtx, id: string, body: DebitNoteBody, expectedVersion: number): Promise<void> {
  const type = debitNotes.DEBIT_NOTE_SPEC.reviewType as ReviewDocumentType;
  const edit = await reviewService.beginContentEdit(ctx, type, id);
  if (edit.mode === 'unreviewed') return debitNotes.updateDraft(ctx, id, body, expectedVersion);
  const before = await debitNoteAdapter.load(ctx, id, { lock: false });
  await debitNotes.updateDraft(ctx, id, body, expectedVersion);
  const after = await debitNoteAdapter.load(ctx, id, { lock: false });
  await reviewService.recordContentEdit(ctx, type, id, { mode: edit.mode, before: before.snapshot, after: after.snapshot });
}
