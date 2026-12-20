import type { CreditNoteBody, ReviewDocumentType } from '@books/shared';

import * as creditRepo from './sales.credit-notes.repository.js';
import * as creditNotes from './sales.credit-notes.service.js';
import * as repo from './sales.documents.repository.js';
import { lockSourceDocuments } from './sales.links.js';
import { registerSalesReviewType, type SalesSnapshotExtension } from './sales.review-adapter.js';
import type { SalesCtx } from './sales.types.js';
import * as reviewService from '../review/review.service.js';

/**
 * T-1305 D7: the credit-note review adapter, built by the T-1303 factory. Numbered on submit,
 * `onApproved` posts through the credit-note service (the single posting path), a discarded
 * numbered note is voided. The snapshot adds the original invoice, the kind and the reason, and
 * an "invoice line" column; a credit note has no due date. Validation runs in `post` mode, and
 * the invoice is locked first, so an over-credit blocks a submit and cannot race another note.
 */

const L = 'review.credit_note';

async function snapshotExtension(ctx: SalesCtx, header: repo.HeaderRow, lines: repo.LineRow[]): Promise<SalesSnapshotExtension> {
  const invoice = header.originalInvoiceId ? await repo.findHeader(ctx.client, ctx.companyId, header.originalInvoiceId) : null;
  const numbers = await creditRepo.lineNumbers(
    ctx.client,
    ctx.companyId,
    lines.map((l) => l.sourceLineId).filter((x): x is string => !!x),
  );
  return {
    omitFields: ['dueDate', 'customerReference'],
    fields: [
      { key: 'originalInvoice', labelKey: `${L}.field.originalInvoice`, kind: 'ref', value: header.originalInvoiceId, display: invoice?.number ?? null },
      { key: 'kind', labelKey: `${L}.field.kind`, kind: 'enum', value: header.creditNoteKind, display: null },
      { key: 'reason', labelKey: `${L}.field.reason`, kind: 'text', value: header.reason, display: null },
    ],
    columns: [{ key: 'invoiceLine', labelKey: `${L}.column.invoiceLine`, kind: 'text' }],
    cells: new Map(
      lines.map((l) => [l.lineNo, { invoiceLine: { value: l.sourceLineId && numbers.has(l.sourceLineId) ? `#${numbers.get(l.sourceLineId)}` : null, display: null } }]),
    ),
  };
}

export const creditNoteAdapter = registerSalesReviewType('credit_note', creditNotes.CREDIT_NOTE_SPEC, {
  post: creditNotes.post,
  validateMode: 'post',
  async beforeValidate(ctx, header) {
    if (header.originalInvoiceId) await lockSourceDocuments(ctx.client, ctx.companyId, [header.originalInvoiceId]);
  },
  snapshotExtension,
});

/**
 * Edit a DRAFT credit note. Without a review item (never submitted) it is a plain edit. With one,
 * the engine decides who may edit in which state and the edit is recorded with before and after
 * snapshots (the T-1303 `updateDraft` pattern, for the credit-note save).
 */
export async function updateDraft(ctx: SalesCtx, id: string, body: CreditNoteBody, expectedVersion: number): Promise<void> {
  const type = creditNotes.CREDIT_NOTE_SPEC.reviewType as ReviewDocumentType;
  const edit = await reviewService.beginContentEdit(ctx, type, id);
  if (edit.mode === 'unreviewed') return creditNotes.updateDraft(ctx, id, body, expectedVersion);
  const before = await creditNoteAdapter.load(ctx, id, { lock: false });
  await creditNotes.updateDraft(ctx, id, body, expectedVersion);
  const after = await creditNoteAdapter.load(ctx, id, { lock: false });
  await reviewService.recordContentEdit(ctx, type, id, { mode: edit.mode, before: before.snapshot, after: after.snapshot });
}
