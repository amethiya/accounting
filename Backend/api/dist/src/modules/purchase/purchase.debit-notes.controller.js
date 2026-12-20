import * as debitNotesReview from './purchase.debit-notes.review.js';
import * as debitNotes from './purchase.debit-notes.service.js';
import { policyCtxOf, purchaseCtxOf } from './purchase.documents.controller.js';
import * as core from './purchase.documents.service.js';
import * as purchaseReview from './purchase.review.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';
const SPEC = debitNotes.DEBIT_NOTE_SPEC;
const TYPE = 'debit_note';
/** `purchase.create`: a draft debit note from a posted bill. */
export async function createFromBill(request, reply) {
    const ctx = await purchaseCtxOf(request);
    const created = await debitNotes.createFromBill(ctx, request.params.id, request.body);
    const document = await core.getDetail(ctx, SPEC, created.id);
    await reply.status(HTTP_STATUS.CREATED).send({ document, warnings: document.issues.warnings, prefill: created.prefill });
}
/** `purchase.edit`: replaces every line of a draft at the version the caller saw. */
export async function update(request, reply) {
    const ctx = await purchaseCtxOf(request);
    const { id } = request.params;
    const { expectedVersion, ...body } = request.body;
    await debitNotesReview.updateDraft(ctx, id, body, expectedVersion);
    const document = await core.getDetail(ctx, SPEC, id);
    await reply.status(HTTP_STATUS.OK).send({ document, warnings: document.issues.warnings });
}
/** `purchase.approve` and the direct-post gate; `confirmed: true` is enforced by the body schema. */
export async function post(request, reply) {
    const ctx = await purchaseCtxOf(request);
    const { id } = request.params;
    await purchaseReview.assertNotUnderReview(ctx, SPEC, id);
    await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), TYPE);
    const { warnings } = await debitNotes.post(ctx, id, { expectedVersion: request.body.expectedVersion });
    await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, SPEC, id), warnings });
}
/** `purchase.delete`; a posted change in a practice-controlled company is the managing firm's. */
export async function voidDebitNote(request, reply) {
    const ctx = await purchaseCtxOf(request);
    const { id } = request.params;
    await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), TYPE);
    const { warnings } = await debitNotes.voidDebitNote(ctx, id, request.body);
    await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, SPEC, id), warnings });
}
//# sourceMappingURL=purchase.debit-notes.controller.js.map