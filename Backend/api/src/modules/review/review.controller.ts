import { idempotencyKeyHeader } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as bulk from './review.bulk.service.js';
import * as comments from './review.comments.service.js';
import * as reads from './review.read.service.js';
import type {
  CreateReviewCommentBody,
  ReviewEventSeqParams,
  ReviewItemListQuery,
  ReviewStatusQuery,
  ApproveReviewBody,
  BulkApproveBody,
  DiscardReviewBody,
  RejectReviewBody,
  ReviewItemIdParams,
  SubmitReviewBody,
  WithdrawReviewBody,
} from './review.schema.js';
import * as service from './review.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/**
 * HTTP translation only (HANDOFF §3.1). The company always comes from the
 * request's session (`request.tenancy`), never from the client; a caller with
 * no company gets a typed 403 before any body is parsed. Every route declares
 * `company.view` and the service then requires the document type's own
 * `<module>.<action>` from the admitting assignment's set (T-1001 D15).
 */
async function reviewCtx(request: FastifyRequest): Promise<service.ReviewCtx> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
  return service.buildReviewCtx({
    client: request.pg,
    companyId: request.tenancy.companyId,
    userId: request.auth.userId,
    ip: request.ip,
    requestId: request.id,
    tenancy: request.tenancy,
  });
}

export async function companyGuard(request: FastifyRequest): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
}

export async function submit(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const result = await service.submit(await reviewCtx(request), request.body as SubmitReviewBody);
  await reply.status(result.created ? HTTP_STATUS.CREATED : HTTP_STATUS.OK).send({ item: result.item });
}

export async function withdraw(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { id } = request.params as ReviewItemIdParams;
  await reply.status(HTTP_STATUS.OK).send({ item: await service.withdraw(await reviewCtx(request), id, request.body as WithdrawReviewBody) });
}

export async function open(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { id } = request.params as ReviewItemIdParams;
  await reply.status(HTTP_STATUS.OK).send({ item: await service.open(await reviewCtx(request), id) });
}

export async function approve(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { id } = request.params as ReviewItemIdParams;
  await reply.status(HTTP_STATUS.OK).send(await service.approve(await reviewCtx(request), id, request.body as ApproveReviewBody));
}

export async function bulkApprove(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const raw = request.headers['idempotency-key'];
  const parsed = idempotencyKeyHeader.safeParse(typeof raw === 'string' ? raw : undefined);
  if (!parsed.success) {
    throw new AppError('REVIEW_IDEMPOTENCY_KEY_REQUIRED', undefined, {
      fieldIssues: { 'idempotency-key': [{ code: raw === undefined ? 'REQUIRED' : 'FORMAT_INVALID' }] },
    });
  }
  await reply.status(HTTP_STATUS.OK).send(await bulk.bulkApprove(await reviewCtx(request), parsed.data, request.body as BulkApproveBody));
}

export async function reject(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { id } = request.params as ReviewItemIdParams;
  await reply.status(HTTP_STATUS.OK).send({ item: await service.reject(await reviewCtx(request), id, request.body as RejectReviewBody) });
}

export async function discard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { id } = request.params as ReviewItemIdParams;
  await reply.status(HTTP_STATUS.OK).send({ item: await service.discard(await reviewCtx(request), id, request.body as DiscardReviewBody) });
}

// ------------------------------------------------------------ T-1003 reads

export async function listItems(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await reads.listItems(await reviewCtx(request), request.query as ReviewItemListQuery));
}

export async function getItem(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { id } = request.params as ReviewItemIdParams;
  await reply.status(HTTP_STATUS.OK).send(await reads.getItem(await reviewCtx(request), id));
}

export async function listEvents(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { id } = request.params as ReviewItemIdParams;
  await reply.status(HTTP_STATUS.OK).send(await reads.listEvents(await reviewCtx(request), id));
}

export async function getEvent(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { id, seq } = request.params as ReviewEventSeqParams;
  await reply.status(HTTP_STATUS.OK).send(await reads.getEventSnapshots(await reviewCtx(request), id, seq));
}

export async function listComments(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { id } = request.params as ReviewItemIdParams;
  await reply.status(HTTP_STATUS.OK).send(await comments.listComments(await reviewCtx(request), id));
}

export async function createComment(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const { id } = request.params as ReviewItemIdParams;
  await reply.status(HTTP_STATUS.CREATED).send(await comments.createComment(await reviewCtx(request), id, request.body as CreateReviewCommentBody));
}

export async function getStatus(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const q = request.query as ReviewStatusQuery;
  await reply.status(HTTP_STATUS.OK).send(await reads.getStatus(await reviewCtx(request), q.documentType, q.documentId));
}
