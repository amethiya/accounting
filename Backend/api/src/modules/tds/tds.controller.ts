import type {
  CancelTdsBody,
  CreateTdsDepositBody,
  CreateTdsEntryBody,
  SetTdsChallanBody,
  SetTdsPartySectionBody,
  TdsExclusionBody,
  TdsExclusionParams,
  TdsExportQuery,
  TdsPeriodQuery,
  TdsYearQuery,
  UpdateTdsSettingsBody,
} from '@books/shared';
import { tdsYearRange } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as exporter from './tds.export.js';
import * as read from './tds.read.service.js';
import * as repo from './tds.repository.js';
import type { TdsCtx } from './tds.types.js';
import * as write from './tds.write.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { todayIst } from '../gst/gst.rules.service.js';
import * as reviewService from '../review/review.service.js';

/** HTTP translation only (T-4901). The company comes from the session, never from the client. */

export async function companyGuard(request: FastifyRequest): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
}

export async function ctxOf(request: FastifyRequest): Promise<TdsCtx> {
  await companyGuard(request);
  return reviewService.buildReviewCtx({
    client: request.pg!,
    companyId: request.tenancy!.companyId!,
    userId: request.auth!.userId,
    ip: request.ip,
    requestId: request.id,
    tenancy: request.tenancy!,
  });
}

export const ok = async (reply: FastifyReply, body: unknown, status: number = HTTP_STATUS.OK): Promise<void> => {
  await reply.status(status).send(body);
};
export const idOf = (request: FastifyRequest): string => (request.params as { id: string }).id;

export async function getSections(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await ctxOf(request);
  const first = tdsYearRange(2026).from;
  const today = todayIst();
  await ok(reply, { items: await repo.listSections(ctx.client, today < first ? first : today) });
}

export async function getSettings(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, await write.getSettings(await ctxOf(request)));
}

export async function putSettings(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, await write.updateSettings(await ctxOf(request), request.body as UpdateTdsSettingsBody));
}

export async function getSummary(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, await read.getSummary(await ctxOf(request), request.query as TdsPeriodQuery));
}

export async function getDue(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, await read.getDue(await ctxOf(request)));
}

export async function getPending(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, await read.getPending(await ctxOf(request), request.query as TdsPeriodQuery));
}

export async function getParties(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, { items: await read.getParties(await ctxOf(request), request.query as TdsYearQuery) });
}

export async function putPartySection(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await write.setPartySection(await ctxOf(request), (request.params as { partyId: string }).partyId, request.body as SetTdsPartySectionBody);
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}

export async function postExclusion(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await write.exclude(await ctxOf(request), request.body as TdsExclusionBody);
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}

export async function deleteExclusion(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await write.include(await ctxOf(request), request.params as TdsExclusionParams);
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
}

export async function getEntries(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const entries = await read.getEntries(await ctxOf(request), request.query as TdsPeriodQuery);
  await ok(reply, { items: entries.map((e) => e.view) });
}

export async function postEntry(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, await write.createEntry(await ctxOf(request), request.body as CreateTdsEntryBody), HTTP_STATUS.CREATED);
}

export async function matchEntry(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, await write.matchEntry(await ctxOf(request), idOf(request)));
}

export async function cancelEntry(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, await write.cancelEntry(await ctxOf(request), idOf(request), request.body as CancelTdsBody));
}

export async function getDeposits(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, { items: await read.getDeposits(await ctxOf(request), request.query as TdsPeriodQuery) });
}

export async function postDeposit(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, await write.createDeposit(await ctxOf(request), request.body as CreateTdsDepositBody), HTTP_STATUS.CREATED);
}

export async function putChallan(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, await write.setChallan(await ctxOf(request), idOf(request), request.body as SetTdsChallanBody));
}

export async function cancelDeposit(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await ok(reply, await write.cancelDeposit(await ctxOf(request), idOf(request), request.body as CancelTdsBody));
}

export async function exportQuarter(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await sendFile(reply, await exporter.exportQuarter(await ctxOf(request), request.query as TdsExportQuery));
}

export async function sendFile(reply: FastifyReply, file: exporter.TdsFile): Promise<void> {
  await reply
    .status(HTTP_STATUS.OK)
    .header('Content-Type', file.contentType)
    .header('Content-Disposition', `attachment; filename="${file.filename}"`)
    .header('Cache-Control', 'no-store')
    .header('Access-Control-Expose-Headers', 'Content-Disposition')
    .send(file.body);
}
