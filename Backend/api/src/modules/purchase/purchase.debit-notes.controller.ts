import type { CreateDebitNoteBody, DebitNoteBody, PurchasePostBody, PurchaseVoidBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as debitNotesReview from './purchase.debit-notes.review.js';
import * as debitNotes from './purchase.debit-notes.service.js';
import { policyCtxOf, purchaseCtxOf } from './purchase.documents.controller.js';
import * as core from './purchase.documents.service.js';
import * as purchaseReview from './purchase.review.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';

/**
 * HTTP translation for the debit-note endpoints that differ from the shared handlers (T-1405
 * #3, #4, #5, #7). List, detail and discard come from `makePurchaseDocumentController`.
 */
interface IdParams {
  id: string;
}

const SPEC = debitNotes.DEBIT_NOTE_SPEC;
const TYPE = 'debit_note';

/** `purchase.create`: a draft debit note from a posted bill. */
export async function createFromBill(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  const created = await debitNotes.createFromBill(ctx, (request.params as IdParams).id, request.body as CreateDebitNoteBody);
  const document = await core.getDetail(ctx, SPEC, created.id);
  await reply.status(HTTP_STATUS.CREATED).send({ document, warnings: document.issues.warnings, prefill: created.prefill });
}

/** `purchase.edit`: replaces every line of a draft at the version the caller saw. */
export async function update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  const { id } = request.params as IdParams;
  const { expectedVersion, ...body } = request.body as DebitNoteBody & { expectedVersion: number };
  await debitNotesReview.updateDraft(ctx, id, body, expectedVersion);
  const document = await core.getDetail(ctx, SPEC, id);
  await reply.status(HTTP_STATUS.OK).send({ document, warnings: document.issues.warnings });
}

/** `purchase.approve` and the direct-post gate; `confirmed: true` is enforced by the body schema. */
export async function post(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  const { id } = request.params as IdParams;
  await purchaseReview.assertNotUnderReview(ctx, SPEC, id);
  await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), TYPE);
  await reviewService.assertNoApprovalRule(policyCtxOf(ctx), TYPE, id);
  const { warnings } = await debitNotes.post(ctx, id, { expectedVersion: (request.body as PurchasePostBody).expectedVersion });
  await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, SPEC, id), warnings });
}

/** `purchase.delete`; a posted change in a practice-controlled company is the managing firm's. */
export async function voidDebitNote(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await purchaseCtxOf(request);
  const { id } = request.params as IdParams;
  await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), TYPE);
  const { warnings } = await debitNotes.voidDebitNote(ctx, id, request.body as PurchaseVoidBody);
  await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, SPEC, id), warnings });
}
