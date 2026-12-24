import type { BrandAssetKind, BrandAssignRequest, BrandCreateRequest, BrandListQuery, BrandUpdateRequest, BrandVersionRequest } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as domains from './branding.domains.service.js';
import * as service from './branding.manage.service.js';
import * as brandService from './branding.service.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/** T-2301: HTTP translation for /branding/brands. Only platform and partner scopes may call; CA firm and company get 403. */
interface IdParams {
  id: string;
}

function ctxOf(request: FastifyRequest): service.BrandsCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  const { scopeType, partnerId } = request.tenancy;
  if (scopeType !== 'platform' && scopeType !== 'partner') throw new AppError('TENANCY_SCOPE_FORBIDDEN');
  return {
    client: request.pg,
    actor: { userId: request.auth.userId, ip: request.ip, requestId: request.id },
    scopeType,
    partnerId: scopeType === 'partner' ? partnerId : null,
  };
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.list(ctxOf(request), request.query as BrandListQuery));
}

export async function get(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.get(ctxOf(request), (request.params as IdParams).id));
}

export async function validate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  ctxOf(request);
  await reply.status(HTTP_STATUS.OK).send(service.validate((request.body as { brand: unknown }).brand));
}

export async function create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.CREATED).send(await service.create(ctxOf(request), request.body as BrandCreateRequest));
}

export async function update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.update(ctxOf(request), (request.params as IdParams).id, request.body as BrandUpdateRequest));
}

export async function assign(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.assign(ctxOf(request), (request.params as IdParams).id, request.body as BrandAssignRequest));
}

export async function archive(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.archive(ctxOf(request), (request.params as IdParams).id, (request.body as BrandVersionRequest).version));
}

export async function restore(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await service.restore(ctxOf(request), (request.params as IdParams).id, (request.body as BrandVersionRequest).version));
}

/** T-5601: any signed-in person, for the place they are working in. */
export async function current(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.pg || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  await reply.status(HTTP_STATUS.OK).send(await brandService.getCurrentBrand(request.pg, request.tenancy));
}

const partnerIdOf = (request: FastifyRequest): string => (request.params as { partnerId: string }).partnerId;

export async function getDomain(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await domains.get(ctxOf(request), partnerIdOf(request)));
}

export async function setDomain(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await domains.set(ctxOf(request), partnerIdOf(request), (request.body as { hostname: string }).hostname));
}

export async function checkDomain(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await domains.check(ctxOf(request), partnerIdOf(request)));
}

export async function removeDomain(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.status(HTTP_STATUS.OK).send(await domains.remove(ctxOf(request), partnerIdOf(request)));
}

const fileRequired = () => new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { file: [{ code: 'FILE_REQUIRED' }] } });

/** Multipart, one file in field `file`; streamed straight to storage, never buffered. */
export function uploadHandler(kind: BrandAssetKind) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const ctx = ctxOf(request);
    if (!request.isMultipart()) throw fileRequired();
    const id = (request.params as IdParams).id;
    const log = (m: string): void => request.log.warn(m);
    let result: Awaited<ReturnType<typeof service.uploadAsset>> | null = null;
    try {
      for await (const part of request.parts()) {
        if (part.type === 'field') continue;
        if (part.fieldname !== 'file' || result !== null) {
          part.file.resume();
          throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { file: [{ code: 'FILE_COUNT_INVALID' }] } });
        }
        try {
          result = await service.uploadAsset(ctx, id, kind, part.file, log);
        } finally {
          part.file.resume();
        }
      }
      if (result === null) throw fileRequired();
    } catch (error) {
      // The upload succeeded but the request then failed: the transaction rolls back, so the stored file goes too.
      if (result !== null) await service.discardStoredAsset(result.storedKey, log);
      throw error;
    }
    await reply.status(HTTP_STATUS.OK).send(result.detail);
  };
}

export function removeAssetHandler(kind: BrandAssetKind) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    await reply.status(HTTP_STATUS.OK).send(await service.removeUploadedAsset(ctxOf(request), (request.params as IdParams).id, kind, (m) => request.log.warn(m)));
  };
}
