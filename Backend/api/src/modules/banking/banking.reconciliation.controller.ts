import type { AutoMatchBody, ManualMatchBody, ReconBrsQuery, ReconWorkspaceQuery, StatementLineEntryBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { policyCtxOf } from './banking.documents.controller.js';
import * as docService from './banking.documents.service.js';
import * as service from './banking.reconciliation.service.js';
import { bankingCtxOf } from './banking.settlements.controller.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';

/**
 * T-1607: HTTP translation for reconciliation. Rules live in the services; the company comes from the caller's session,
 * never from the client, and the bank account in the path is verified against it by the service
 * (`BANKING_RECON_ACCOUNT_INVALID` for anything else).
 */

interface AccountParams {
  bankAccountId: string;
}

interface LineParams extends AccountParams {
  txnId: string;
}

export async function accounts(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await service.listAccounts(ctx));
}

export async function workspace(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await service.getWorkspace(ctx, (request.params as AccountParams).bankAccountId, request.query as ReconWorkspaceQuery));
}

export async function brs(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await service.getBrs(ctx, (request.params as AccountParams).bankAccountId, (request.query as ReconBrsQuery).asOf));
}

export async function autoMatchPreview(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await service.previewAutoMatch(ctx, (request.params as AccountParams).bankAccountId, (request.body as { asOf: string }).asOf));
}

/** `banking.create`; `post: true` also needs `banking.approve`, the direct-post gate and `confirmed: true` (T-1603 D4). */
export async function entryFromLine(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  const { bankAccountId, txnId } = request.params as LineParams;
  const { post: shouldPost, confirmed, ...body } = request.body as StatementLineEntryBody;
  if (shouldPost) {
    reviewService.requireKey(ctx, 'banking.approve');
    // The document type follows the line's direction; both types have the same direct-post gate, checked again below once it is known.
    if (confirmed !== true) throw new AppError('REVIEW_NOT_CONFIRMED');
  }
  const created = await service.createEntryFromLine(ctx, bankAccountId, txnId, body);
  let warnings;
  if (shouldPost) {
    await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), created.docType);
    await reviewService.assertNoApprovalRule(policyCtxOf(ctx), created.docType, created.id);
    warnings = (await docService.post(ctx, created.docType, created.id, { expectedVersion: 1 })).warnings;
  }
  const document = await docService.getDetail(ctx, created.id, created.docType);
  await reply.status(HTTP_STATUS.CREATED).send({ document, warnings: warnings ?? document.issues.warnings });
}

export async function autoMatchConfirm(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await service.confirmAutoMatch(ctx, (request.params as AccountParams).bankAccountId, request.body as AutoMatchBody));
}

export async function createMatch(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  await reply.status(HTTP_STATUS.CREATED).send(await service.createManualMatch(ctx, (request.params as AccountParams).bankAccountId, request.body as ManualMatchBody));
}

export async function undoMatch(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  const { bankAccountId, matchId } = request.params as AccountParams & { matchId: string };
  await reply.status(HTTP_STATUS.OK).send(await service.undoMatch(ctx, bankAccountId, matchId, (request.body as { reason?: string } | undefined)?.reason));
}
