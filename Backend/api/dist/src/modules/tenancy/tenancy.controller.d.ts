import { type DiscoverCompaniesQuery, type ListQuery, type UpdateCompanyProfileBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { CaFirmIdParams, CompanyIdParams, CreateCaFirmBody, CreateCompanyBody, CreatePartnerBody, PartnerIdParams, UpdateCaFirmBody, UpdateCompanyBody, UpdatePartnerBody } from './tenancy.schema.js';
/** `GET /companies` — T-0601 #24: paginated, searchable discovery across every tier the caller is admitted through. */
export declare function discoverCompanies(request: FastifyRequest<{
    Querystring: DiscoverCompaniesQuery;
}>, reply: FastifyReply): Promise<never>;
export declare function getCompany(request: FastifyRequest<{
    Params: CompanyIdParams;
}>, reply: FastifyReply): Promise<never>;
/** `POST /companies/:id/switch` — confirms the caller may act as this company and audits the switch (with `via`). */
export declare function switchCompany(request: FastifyRequest<{
    Params: CompanyIdParams;
}>, reply: FastifyReply): Promise<never>;
/** `GET /me/scopes`. */
export declare function listMyScopes(request: FastifyRequest<{
    Querystring: ListQuery;
}>, reply: FastifyReply): Promise<never>;
export declare function createCompany(request: FastifyRequest<{
    Body: CreateCompanyBody;
}>, reply: FastifyReply): Promise<never>;
export declare function updateCompany(request: FastifyRequest<{
    Params: CompanyIdParams;
    Body: UpdateCompanyBody;
}>, reply: FastifyReply): Promise<never>;
export declare function listPartners(request: FastifyRequest<{
    Querystring: ListQuery;
}>, reply: FastifyReply): Promise<never>;
export declare function getPartner(request: FastifyRequest<{
    Params: PartnerIdParams;
}>, reply: FastifyReply): Promise<never>;
export declare function createPartner(request: FastifyRequest<{
    Body: CreatePartnerBody;
}>, reply: FastifyReply): Promise<never>;
export declare function updatePartner(request: FastifyRequest<{
    Params: PartnerIdParams;
    Body: UpdatePartnerBody;
}>, reply: FastifyReply): Promise<never>;
export declare function listCaFirms(request: FastifyRequest<{
    Querystring: ListQuery;
}>, reply: FastifyReply): Promise<never>;
export declare function getCaFirm(request: FastifyRequest<{
    Params: CaFirmIdParams;
}>, reply: FastifyReply): Promise<never>;
export declare function createCaFirm(request: FastifyRequest<{
    Body: CreateCaFirmBody;
}>, reply: FastifyReply): Promise<never>;
export declare function updateCaFirm(request: FastifyRequest<{
    Params: CaFirmIdParams;
    Body: UpdateCaFirmBody;
}>, reply: FastifyReply): Promise<never>;
export declare function getProfile(request: FastifyRequest<{
    Params: CompanyIdParams;
}>, reply: FastifyReply): Promise<never>;
export declare function updateProfile(request: FastifyRequest<{
    Params: CompanyIdParams;
    Body: UpdateCompanyProfileBody;
}>, reply: FastifyReply): Promise<never>;
/** `PUT /companies/:id/logo` — exactly one `file` part, buffered (the limit is 1 MB). */
export declare function putLogo(request: FastifyRequest<{
    Params: CompanyIdParams;
}>, reply: FastifyReply): Promise<never>;
export declare function deleteLogo(request: FastifyRequest<{
    Params: CompanyIdParams;
}>, reply: FastifyReply): Promise<never>;
/** `GET /companies/:id/logo` — image bytes with an ETag of the content hash; 304 on a matching `If-None-Match`. */
export declare function getLogo(request: FastifyRequest<{
    Params: CompanyIdParams;
}>, reply: FastifyReply): Promise<never>;
