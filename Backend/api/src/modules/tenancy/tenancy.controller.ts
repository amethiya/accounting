import { type DiscoverCompaniesQuery, type ListQuery, type UpdateCompanyProfileBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';

import * as profileService from './tenancy.profile.service.js';
import type {
  CaFirmIdParams,
  CompanyIdParams,
  CreateCaFirmBody,
  CreateCompanyBody,
  CreatePartnerBody,
  PartnerIdParams,
  UpdateCaFirmBody,
  UpdateCompanyBody,
  UpdatePartnerBody,
} from './tenancy.schema.js';
import * as tenancyService from './tenancy.service.js';
import type { AuthContext, TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';

/**
 * Translates HTTP ↔ service (HANDOFF §3.1) — no business logic here. Every
 * handler below needs `request.pg` (the per-request RLS-scoped client
 * `tenancy.plugin.ts` opens), `request.auth` and `request.tenancy` — all
 * three are guaranteed for a non-public route (auth.plugin → tenancy.plugin
 * order, common/context.ts), the check here is defensive only.
 */
interface RequestCtx {
  pg: PoolClient;
  auth: AuthContext;
  tenancy: TenancyContext;
}

function requireCtx(request: FastifyRequest): RequestCtx {
  if (!request.pg || !request.auth || !request.tenancy) {
    throw new AppError('TENANCY_SCOPE_REQUIRED');
  }
  return { pg: request.pg, auth: request.auth, tenancy: request.tenancy };
}

function actorFrom(request: FastifyRequest): tenancyService.Actor {
  return {
    ...(request.auth?.userId !== undefined ? { userId: request.auth.userId } : {}),
    ip: request.ip,
    requestId: request.id,
  };
}

/** `GET /companies` — T-0601 #24: paginated, searchable discovery across every tier the caller is admitted through. */
export async function discoverCompanies(request: FastifyRequest<{ Querystring: DiscoverCompaniesQuery }>, reply: FastifyReply) {
  const { pg, auth, tenancy } = requireCtx(request);
  const companies = await tenancyService.discoverCompanies(pg, auth.userId, tenancy, request.query);
  return reply.status(HTTP_STATUS.OK).send(companies);
}

export async function getCompany(request: FastifyRequest<{ Params: CompanyIdParams }>, reply: FastifyReply) {
  const { pg, auth, tenancy } = requireCtx(request);
  const company = await tenancyService.getCompanyWithVia(pg, auth.userId, tenancy, request.params.id);
  return reply.status(HTTP_STATUS.OK).send(company);
}

/** `POST /companies/:id/switch` — confirms the caller may act as this company and audits the switch (with `via`). */
export async function switchCompany(request: FastifyRequest<{ Params: CompanyIdParams }>, reply: FastifyReply) {
  const { pg, auth, tenancy } = requireCtx(request);
  const company = await tenancyService.switchCompany(pg, auth.userId, tenancy, request.params.id, actorFrom(request));
  return reply.status(HTTP_STATUS.OK).send(company);
}

/** `GET /me/scopes`. */
export async function listMyScopes(request: FastifyRequest<{ Querystring: ListQuery }>, reply: FastifyReply) {
  const { pg, auth, tenancy } = requireCtx(request);
  const result = await tenancyService.listMyScopes(pg, auth.userId, tenancy, request.query);
  return reply.status(HTTP_STATUS.OK).send(result);
}

export async function createCompany(request: FastifyRequest<{ Body: CreateCompanyBody }>, reply: FastifyReply) {
  const { pg, auth, tenancy } = requireCtx(request);
  const body = request.body;
  // Conditionally spread each optional field rather than always assigning
  // the key (possibly `undefined`): every one of these is declared plain
  // `field?: T` on CreateCompanyInput, and `exactOptionalPropertyTypes`
  // treats "present with value undefined" as a different, disallowed shape
  // from "key omitted" — same pattern as audit.service.ts's `toInsert`.
  const company = await tenancyService.createCompany(
    pg,
    auth.userId,
    tenancy,
    {
      name: body.name,
      partnerId: body.partnerId ?? null,
      ...(body.legalName !== undefined ? { legalName: body.legalName } : {}),
      ...(body.gstin !== undefined ? { gstin: body.gstin } : {}),
      ...(body.pan !== undefined ? { pan: body.pan } : {}),
      ...(body.stateCode !== undefined ? { stateCode: body.stateCode } : {}),
      ...(body.financialYearStartMonth !== undefined ? { financialYearStartMonth: body.financialYearStartMonth } : {}),
      // T-0607: `caFirmId` is passed through only so the service can refuse it.
      ...(body.caFirmId !== undefined ? { caFirmId: body.caFirmId } : {}),
    },
    actorFrom(request),
  );
  return reply.status(HTTP_STATUS.CREATED).send(company);
}

export async function updateCompany(
  request: FastifyRequest<{ Params: CompanyIdParams; Body: UpdateCompanyBody }>,
  reply: FastifyReply,
) {
  const { pg, auth, tenancy } = requireCtx(request);
  const body = request.body;
  const company = await tenancyService.updateCompany(
    pg,
    auth.userId,
    tenancy,
    request.params.id,
    {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.legalName !== undefined ? { legalName: body.legalName } : {}),
      ...(body.gstin !== undefined ? { gstin: body.gstin } : {}),
      ...(body.pan !== undefined ? { pan: body.pan } : {}),
      ...(body.stateCode !== undefined ? { stateCode: body.stateCode } : {}),
      ...(body.financialYearStartMonth !== undefined ? { financialYearStartMonth: body.financialYearStartMonth } : {}),
      ...(body.caFirmId !== undefined ? { caFirmId: body.caFirmId } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
    },
    actorFrom(request),
  );
  return reply.status(HTTP_STATUS.OK).send(company);
}

// ---------------------------------------------------------------- partners

export async function listPartners(request: FastifyRequest<{ Querystring: ListQuery }>, reply: FastifyReply) {
  const { pg, auth } = requireCtx(request);
  const result = await tenancyService.listPartners(pg, auth.userId, request.query);
  return reply.status(HTTP_STATUS.OK).send(result);
}

export async function getPartner(request: FastifyRequest<{ Params: PartnerIdParams }>, reply: FastifyReply) {
  const { pg, auth } = requireCtx(request);
  const partner = await tenancyService.getPartner(pg, auth.userId, request.params.id);
  return reply.status(HTTP_STATUS.OK).send(partner);
}

export async function createPartner(request: FastifyRequest<{ Body: CreatePartnerBody }>, reply: FastifyReply) {
  const { pg, auth } = requireCtx(request);
  const partner = await tenancyService.createPartner(pg, auth.userId, request.body, actorFrom(request));
  return reply.status(HTTP_STATUS.CREATED).send(partner);
}

export async function updatePartner(
  request: FastifyRequest<{ Params: PartnerIdParams; Body: UpdatePartnerBody }>,
  reply: FastifyReply,
) {
  const { pg, auth } = requireCtx(request);
  const body = request.body;
  const partner = await tenancyService.updatePartner(
    pg,
    auth.userId,
    request.params.id,
    {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
    },
    actorFrom(request),
  );
  return reply.status(HTTP_STATUS.OK).send(partner);
}

// ---------------------------------------------------------------- ca_firms

export async function listCaFirms(request: FastifyRequest<{ Querystring: ListQuery }>, reply: FastifyReply) {
  const { pg } = requireCtx(request);
  const result = await tenancyService.listCaFirms(pg, request.query);
  return reply.status(HTTP_STATUS.OK).send(result);
}

export async function getCaFirm(request: FastifyRequest<{ Params: CaFirmIdParams }>, reply: FastifyReply) {
  const { pg } = requireCtx(request);
  const firm = await tenancyService.getCaFirm(pg, request.params.id);
  return reply.status(HTTP_STATUS.OK).send(firm);
}

export async function createCaFirm(request: FastifyRequest<{ Body: CreateCaFirmBody }>, reply: FastifyReply) {
  const { pg, auth, tenancy } = requireCtx(request);
  const body = request.body;
  const firm = await tenancyService.createCaFirm(
    pg,
    auth.userId,
    tenancy,
    {
      name: body.name,
      ...(body.registrationNumber !== undefined ? { registrationNumber: body.registrationNumber } : {}),
      ...(body.partnerId !== undefined ? { partnerId: body.partnerId } : {}),
    },
    actorFrom(request),
  );
  return reply.status(HTTP_STATUS.CREATED).send(firm);
}

export async function updateCaFirm(
  request: FastifyRequest<{ Params: CaFirmIdParams; Body: UpdateCaFirmBody }>,
  reply: FastifyReply,
) {
  const { pg, auth, tenancy } = requireCtx(request);
  const body = request.body;
  const firm = await tenancyService.updateCaFirm(
    pg,
    auth.userId,
    tenancy,
    request.params.id,
    {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.registrationNumber !== undefined ? { registrationNumber: body.registrationNumber } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
    },
    actorFrom(request),
  );
  return reply.status(HTTP_STATUS.OK).send(firm);
}

// ------------------------------------------------- company profile (T-0704)

export async function getProfile(request: FastifyRequest<{ Params: CompanyIdParams }>, reply: FastifyReply) {
  const { pg, tenancy } = requireCtx(request);
  return reply.status(HTTP_STATUS.OK).send(await profileService.getProfile(pg, tenancy, request.params.id));
}

export async function updateProfile(
  request: FastifyRequest<{ Params: CompanyIdParams; Body: UpdateCompanyProfileBody }>,
  reply: FastifyReply,
) {
  const { pg, tenancy } = requireCtx(request);
  const profile = await profileService.updateProfile(pg, tenancy, request.params.id, request.body, actorFrom(request));
  return reply.status(HTTP_STATUS.OK).send(profile);
}

/** `PUT /companies/:id/logo` — exactly one `file` part, buffered (the limit is 1 MB). */
export async function putLogo(request: FastifyRequest<{ Params: CompanyIdParams }>, reply: FastifyReply) {
  const { pg, tenancy } = requireCtx(request);
  if (!request.isMultipart()) {
    throw new AppError('STATEMENT_UPLOAD_MULTIPART_REQUIRED', undefined, { fieldIssues: { file: [{ code: 'FILE_REQUIRED' }] } });
  }
  let bytes: Buffer | null = null;
  try {
    for await (const part of request.parts({ limits: { fileSize: profileService.LOGO_MAX_BYTES, files: 1 } })) {
      if (part.type === 'field') continue;
      if (part.fieldname !== 'file' || bytes !== null) {
        part.file.resume();
        throw new AppError('STATEMENT_UPLOAD_FILE_COUNT_INVALID', undefined, { fieldIssues: { file: [{ code: 'FILE_COUNT_INVALID' }] } });
      }
      bytes = await part.toBuffer();
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    const code = (error as { code?: string }).code;
    if (code === 'FST_REQ_FILE_TOO_LARGE') {
      throw new AppError('COMPANY_LOGO_TOO_LARGE', { maxBytes: profileService.LOGO_MAX_BYTES });
    }
    if (typeof code === 'string' && code.startsWith('FST_')) {
      throw new AppError('STATEMENT_UPLOAD_MULTIPART_MALFORMED', undefined, {
        fieldIssues: { file: [{ code: 'FORMAT_INVALID' }] },
        cause: error,
      });
    }
    throw error;
  }
  if (bytes === null || bytes.length === 0) {
    throw new AppError('STATEMENT_UPLOAD_FILE_REQUIRED', undefined, { fieldIssues: { file: [{ code: 'FILE_REQUIRED' }] } });
  }
  const profile = await profileService.setLogo(pg, tenancy, request.params.id, bytes, actorFrom(request));
  return reply.status(HTTP_STATUS.OK).send(profile);
}

export async function deleteLogo(request: FastifyRequest<{ Params: CompanyIdParams }>, reply: FastifyReply) {
  const { pg, tenancy } = requireCtx(request);
  return reply.status(HTTP_STATUS.OK).send(await profileService.removeLogo(pg, tenancy, request.params.id, actorFrom(request)));
}

/** `GET /companies/:id/logo` — image bytes with an ETag of the content hash; 304 on a matching `If-None-Match`. */
export async function getLogo(request: FastifyRequest<{ Params: CompanyIdParams }>, reply: FastifyReply) {
  const { pg, tenancy } = requireCtx(request);
  const logo = await profileService.readLogo(pg, tenancy, request.params.id);
  const etag = `"${logo.sha256}"`;
  reply.header('Cache-Control', 'private, max-age=300').header('ETag', etag);
  const ifNoneMatch = request.headers['if-none-match'];
  if (typeof ifNoneMatch === 'string' && ifNoneMatch.split(',').some((candidate) => candidate.trim().replace(/^W\//, '') === etag)) {
    return reply.status(304).send();
  }
  return reply.status(HTTP_STATUS.OK).header('Content-Type', logo.contentType).send(logo.bytes);
}
