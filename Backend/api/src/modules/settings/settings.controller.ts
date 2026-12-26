import type { FastifyReply, FastifyRequest } from 'fastify';

import type { PutDocumentDefaultsBody, PutEntryRulesBody, PutFeaturesBody, PutGeneralBody, PutPrintBody, PutReviewPolicyBody } from './settings.schema.js';
import * as service from './settings.service.js';
import type { SettingsCtx } from './settings.types.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/**
 * HTTP translation only (HANDOFF §3.1). The company always comes from the
 * request's session (`request.tenancy`), never from the client; a caller with
 * no company gets a typed 403 before any body is parsed. Copy of the
 * accounting guard, deliberately not imported from it.
 */
export function settingsCtx(request: FastifyRequest): SettingsCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
  return {
    client: request.pg,
    companyId: request.tenancy.companyId,
    actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id },
  };
}

export async function companyGuard(request: FastifyRequest): Promise<void> {
  settingsCtx(request);
}

export async function getSettings(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.getSettings(settingsCtx(request)));
}

export async function getDocumentDefaults(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.getDocumentDefaultsView(settingsCtx(request)));
}

export async function putGeneral(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.putGeneral(settingsCtx(request), request.body as PutGeneralBody));
}

export async function putDocumentDefaults(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.putDocumentDefaults(settingsCtx(request), request.body as PutDocumentDefaultsBody));
}

export async function putEntryRules(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.putEntryRules(settingsCtx(request), request.body as PutEntryRulesBody));
}

export async function putPrint(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.putPrint(settingsCtx(request), request.body as PutPrintBody));
}

export async function putReviewPolicy(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.putReviewPolicy(settingsCtx(request), request.body as PutReviewPolicyBody));
}

export async function putFeatures(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.putFeatures(settingsCtx(request), request.body as PutFeaturesBody));
}
