import type { CancelTdsBody, CreateTdsHeldBody, SetTdsHeldProofBody, TdsHeldExportQuery, TdsHeldYearQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { ctxOf, idOf, ok, sendFile } from './tds.controller.js';
import * as service from './tds.held.service.js';
import { HTTP_STATUS } from '../../common/http.js';

/** HTTP translation only (T-5502). */

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, await service.getHeld(await ctxOf(request), request.query as TdsHeldYearQuery));
}

export async function invoices(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, await service.getInvoices(await ctxOf(request), (request.query as { partyId: string }).partyId));
}

export async function create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, await service.create(await ctxOf(request), request.body as CreateTdsHeldBody), HTTP_STATUS.CREATED);
}

export async function proof(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, await service.setProof(await ctxOf(request), idOf(request), request.body as SetTdsHeldProofBody));
}

export async function match(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, await service.match(await ctxOf(request), idOf(request)));
}

export async function cancel(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, await service.cancel(await ctxOf(request), idOf(request), request.body as CancelTdsBody));
}

export async function exportYear(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await sendFile(reply, await service.exportYear(await ctxOf(request), request.query as TdsHeldExportQuery));
}
