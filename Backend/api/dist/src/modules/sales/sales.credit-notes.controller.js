import * as creditNotesReview from './sales.credit-notes.review.js';
import * as creditNotes from './sales.credit-notes.service.js';
import { policyCtxOf, salesCtxOf } from './sales.documents.controller.js';
import * as core from './sales.documents.service.js';
import * as salesReview from './sales.review.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';
const SPEC = creditNotes.CREDIT_NOTE_SPEC;
const TYPE = 'credit_note';
/** `sales.create`: a draft credit note from a posted invoice. */
export async function createFromInvoice(request, reply) {
    const ctx = await salesCtxOf(request);
    const created = await creditNotes.createFromInvoice(ctx, request.params.id, request.body);
    const document = await core.getDetail(ctx, SPEC, created.id);
    await reply.status(HTTP_STATUS.CREATED).send({ document, warnings: document.issues.warnings, prefill: created.prefill });
}
/** `sales.edit`: replaces every line of a draft at the version the caller saw. */
export async function update(request, reply) {
    const ctx = await salesCtxOf(request);
    const { id } = request.params;
    const { expectedVersion, ...body } = request.body;
    await creditNotesReview.updateDraft(ctx, id, body, expectedVersion);
    const document = await core.getDetail(ctx, SPEC, id);
    await reply.status(HTTP_STATUS.OK).send({ document, warnings: document.issues.warnings });
}
/** `sales.approve` and the direct-post gate; `confirmed: true` is enforced by the body schema. */
export async function post(request, reply) {
    const ctx = await salesCtxOf(request);
    const { id } = request.params;
    await salesReview.assertNotUnderReview(ctx, SPEC, id);
    await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), TYPE);
    const { warnings } = await creditNotes.post(ctx, id, { expectedVersion: request.body.expectedVersion });
    await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, SPEC, id), warnings });
}
/** `sales.delete`; a posted change in a practice-controlled company is the managing firm's. */
export async function voidCreditNote(request, reply) {
    const ctx = await salesCtxOf(request);
    const { id } = request.params;
    await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), TYPE);
    const { warnings } = await creditNotes.voidCreditNote(ctx, id, request.body);
    await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, SPEC, id), warnings });
}
//# sourceMappingURL=sales.credit-notes.controller.js.map