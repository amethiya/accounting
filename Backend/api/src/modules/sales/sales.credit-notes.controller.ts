import type { CreateCreditNoteBody, CreditNoteBody, SalesPostBody, SalesVoidBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as creditNotesReview from './sales.credit-notes.review.js';
import * as creditNotes from './sales.credit-notes.service.js';
import { policyCtxOf, salesCtxOf } from './sales.documents.controller.js';
import * as core from './sales.documents.service.js';
import * as salesReview from './sales.review.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';

/**
 * HTTP translation for the credit-note endpoints that differ from the shared handlers (T-1305
 * #3, #4, #5, #7). List, detail and discard come from `makeSalesDocumentController`.
 */
interface IdParams {
  id: string;
}

const SPEC = creditNotes.CREDIT_NOTE_SPEC;
const TYPE = 'credit_note';

/** `sales.create`: a draft credit note from a posted invoice. */
export async function createFromInvoice(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  const created = await creditNotes.createFromInvoice(ctx, (request.params as IdParams).id, request.body as CreateCreditNoteBody);
  const document = await core.getDetail(ctx, SPEC, created.id);
  await reply.status(HTTP_STATUS.CREATED).send({ document, warnings: document.issues.warnings, prefill: created.prefill });
}

/** `sales.edit`: replaces every line of a draft at the version the caller saw. */
export async function update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  const { id } = request.params as IdParams;
  const { expectedVersion, ...body } = request.body as CreditNoteBody & { expectedVersion: number };
  await creditNotesReview.updateDraft(ctx, id, body, expectedVersion);
  const document = await core.getDetail(ctx, SPEC, id);
  await reply.status(HTTP_STATUS.OK).send({ document, warnings: document.issues.warnings });
}

/** `sales.approve` and the direct-post gate; `confirmed: true` is enforced by the body schema. */
export async function post(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  const { id } = request.params as IdParams;
  await salesReview.assertNotUnderReview(ctx, SPEC, id);
  await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), TYPE);
  await reviewService.assertNoApprovalRule(policyCtxOf(ctx), TYPE, id);
  const { warnings } = await creditNotes.post(ctx, id, { expectedVersion: (request.body as SalesPostBody).expectedVersion });
  await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, SPEC, id), warnings });
}

/** `sales.delete`; a posted change in a practice-controlled company is the managing firm's. */
export async function voidCreditNote(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await salesCtxOf(request);
  const { id } = request.params as IdParams;
  await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), TYPE);
  const { warnings } = await creditNotes.voidCreditNote(ctx, id, request.body as SalesVoidBody);
  await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, SPEC, id), warnings });
}
