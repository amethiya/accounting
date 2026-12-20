import type { CreateSalesReceiptBody, SalesOpenInvoicesQuery, SalesReceiptListQuery, UpdateSalesReceiptBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { idempotencyOf } from './banking.documents.controller.js';
import * as sales from './banking.sales-receipts.service.js';
import { bankingCtxOf } from './banking.settlements.controller.js';
import { HTTP_STATUS } from '../../common/http.js';

/**
 * T-1603 D11: HTTP translation for the Sales User's receipt routes. No business logic, no company id from the client
 * (the company comes from the caller's session). These handlers never post.
 */

interface IdParams {
  id: string;
}

export async function defaults(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await sales.getDefaults(ctx));
}

export async function openInvoices(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await sales.getOpenInvoices(ctx, (request.query as SalesOpenInvoicesQuery).partyId));
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await sales.list(ctx, request.query as SalesReceiptListQuery));
}

export async function get(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await sales.getDetail(ctx, (request.params as IdParams).id));
}

export async function create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  const { replayed, ...result } = await sales.create(ctx, request.body as CreateSalesReceiptBody, idempotencyOf(request));
  await reply.status(replayed ? HTTP_STATUS.OK : HTTP_STATUS.CREATED).send(result);
}

export async function update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await sales.update(ctx, (request.params as IdParams).id, request.body as UpdateSalesReceiptBody));
}

export async function discard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await bankingCtxOf(request);
  const document = await sales.discard(ctx, (request.params as IdParams).id, (request.body as { expectedVersion: number }).expectedVersion);
  await reply.status(HTTP_STATUS.OK).send({ document });
}
