import type { CreateInvoiceShareBody, EmailInvoiceShareBody, SharedInvoiceBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as publicService from './sales.share.public.js';
import * as service from './sales.share.service.js';
import { HTTP_STATUS } from '../../../common/http.js';
import { salesCtxOf } from '../sales.documents.controller.js';

/** M23: HTTP translation only. A response that carries a link or an invoice is never cached. */
const idOf = (request: FastifyRequest): string => (request.params as { id: string }).id;

export async function view(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.view(await salesCtxOf(request), request.tenancy!, idOf(request)));
}

export async function create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const link = await service.create(await salesCtxOf(request), idOf(request), (request.body as CreateInvoiceShareBody).channel);
  await reply.status(HTTP_STATUS.CREATED).header('Cache-Control', 'no-store').send(link);
}

export async function email(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const queued = await service.email(await salesCtxOf(request), request.tenancy!, idOf(request), request.body as EmailInvoiceShareBody);
  await reply.status(HTTP_STATUS.ACCEPTED).send(queued);
}

export async function revoke(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.revoke(await salesCtxOf(request), idOf(request)));
}

export async function lookup(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const invoice = await publicService.lookup((request.body as SharedInvoiceBody).token);
  await reply.status(HTTP_STATUS.OK).header('Cache-Control', 'no-store').send(invoice);
}

export async function pdf(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const file = await publicService.pdf((request.body as SharedInvoiceBody).token, { debug: (obj, msg) => request.log.debug(obj, msg) });
  await reply
    .status(HTTP_STATUS.OK)
    .header('Content-Type', 'application/pdf')
    .header('Content-Disposition', `attachment; filename="${file.filename}"`)
    .header('Cache-Control', 'no-store')
    .send(file.pdf);
}
