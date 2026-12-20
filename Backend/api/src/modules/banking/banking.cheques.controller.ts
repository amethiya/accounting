import type { BounceChequeBody, BouncePreviewBody, ChequeListQuery, MarkPresentedBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as service from './banking.cheques.service.js';
import { policyCtxOf } from './banking.documents.controller.js';
import { bankingCtxOf } from './banking.settlements.controller.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';

/** T-1606: HTTP translation for the cheque register. Rules live in the service; the company comes from the caller's session. */

interface DocParams {
  documentId: string;
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await service.list(ctx, request.query as ChequeListQuery));
}

export async function markPresented(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await service.markPresented(ctx, (request.params as DocParams).documentId, request.body as MarkPresentedBody));
}

/** Bounce is a books change: the posted-change gate applies for the cheque's own document type (D4). */
async function gate(ctx: Awaited<ReturnType<typeof bankingCtxOf>>, documentId: string): Promise<void> {
  const docType = await service.documentTypeOf(ctx, documentId);
  await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), docType);
}

export async function previewBounce(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await service.previewBounce(ctx, (request.params as DocParams).documentId, request.body as BouncePreviewBody));
}

export async function bounce(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  const { documentId } = request.params as DocParams;
  const body = request.body as BounceChequeBody;
  if (body.confirmed !== true) throw new AppError('REVIEW_NOT_CONFIRMED');
  await gate(ctx, documentId);
  await reply.status(HTTP_STATUS.OK).send(await service.bounce(ctx, documentId, body));
}
