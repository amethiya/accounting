import {
  companyProfile,
  companyWithVia,
  discoverCompaniesQuery,
  discoveredCompanyList,
  listQuery,
  myScopeList,
  updateCompanyProfileBody,
} from '@books/shared';

import * as controller from './tenancy.controller.js';
import {
  caFirmIdParams,
  caFirmListResponse,
  caFirmResponse,
  companyIdParams,
  companyResponse,
  createCaFirmBody,
  createCompanyBody,
  createPartnerBody,
  partnerIdParams,
  partnerListResponse,
  partnerResponse,
  updateCaFirmBody,
  updateCompanyBody,
  updatePartnerBody,
} from './tenancy.schema.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * B6 fix (T-0205) routed the companies half of this module: list the
 * companies the caller can act in, switch the active one, and create/edit
 * one. The three read/switch routes below carry a `requiredPermission`
 * rather than `selfService` — they ARE resource-accessing routes (they
 * read/select a `companies` row), so HANDOFF §5.4's "every route declares a
 * permission" rule applies; they require `company.view`, which every seeded
 * role holds. Create/update are gated by `company.create`/`company.edit`,
 * backed by `tenancy.service.ts`'s scope-containment checks and the RLS
 * insert/update checks on `companies` underneath.
 *
 * T-0209 finishes the module: partners, CA firms and company memberships.
 * Every route below carries a scope-containment check in
 * `tenancy.service.ts` on top of its declared permission — the permission
 * key alone is never sufficient (`company.create`/`.edit` are held by roles,
 * e.g. Business Owner, that must never be able to mint a partner or CA firm;
 * containment is what actually stops them). `ca_firm_clients` (CA-firm
 * client assignment) remains the only unrouted part of this module —
 * deliberately: it is the client-engagement model Phase 6 (CA Workspace)
 * designs around, and gets its own ticket ahead of that phase.
 */
export const tenancyRoutes: FastifyPluginAsyncZod = async (app) => {
  // T-0601 D7: `scopeIndependent` — these three routes must work before any
  // scope is chosen (a user with two companies, or 800 clients). The plugin
  // proves `company.view` is held somewhere; the service checks it against
  // each target's own admitting assignment (AC 9).
  app.get(
    '/companies',
    {
      config: { requiredPermission: 'company.view', scopeIndependent: true },
      schema: {
        tags: ['tenancy'],
        summary: 'Discover the companies the caller can open (paginated, searchable)',
        querystring: discoverCompaniesQuery,
        response: { 200: discoveredCompanyList },
      },
    },
    controller.discoverCompanies,
  );

  app.get(
    '/companies/:id',
    {
      config: { requiredPermission: 'company.view', scopeIndependent: true },
      schema: { tags: ['tenancy'], params: companyIdParams, response: { 200: companyWithVia } },
    },
    controller.getCompany,
  );

  app.post(
    '/companies/:id/switch',
    {
      config: { requiredPermission: 'company.view', scopeIndependent: true },
      schema: { tags: ['tenancy'], params: companyIdParams, response: { 200: companyWithVia } },
    },
    controller.switchCompany,
  );

  // Q-ROLE-06 A: `selfService` only for /auth/*, /events and /me/*.
  app.get(
    '/me/scopes',
    {
      config: { selfService: true },
      schema: {
        tags: ['tenancy'],
        summary: "The caller's own assignments, grouped by scope, with names",
        querystring: listQuery,
        response: { 200: myScopeList },
      },
    },
    controller.listMyScopes,
  );

  app.post(
    '/companies',
    {
      config: { requiredPermission: 'company.create' },
      schema: { tags: ['tenancy'], body: createCompanyBody, response: { 201: companyResponse } },
    },
    controller.createCompany,
  );

  app.patch(
    '/companies/:id',
    {
      config: { requiredPermission: 'company.edit' },
      schema: {
        tags: ['tenancy'],
        params: companyIdParams,
        body: updateCompanyBody,
        response: { 200: companyResponse },
      },
    },
    controller.updateCompany,
  );

  // -------------------------------------------------- company profile (T-0704)
  //
  // Company-scoped, NOT scopeIndependent: `X-Company-Id` must equal `:id`
  // (the service answers 403 TENANCY_PATH_COMPANY_MISMATCH otherwise), and the
  // key is checked against the admitting assignment's own set (T-0601 D4), so
  // a CA Owner admitted via the firm can complete a client's profile.

  app.get(
    '/companies/:id/profile',
    {
      config: { requiredPermission: 'company.view' },
      schema: { tags: ['tenancy'], summary: 'Company profile and its missing required fields', params: companyIdParams, response: { 200: companyProfile } },
    },
    controller.getProfile,
  );

  app.put(
    '/companies/:id/profile',
    {
      config: { requiredPermission: 'company.edit' },
      schema: {
        tags: ['tenancy'],
        summary: 'Replace the company profile',
        params: companyIdParams,
        body: updateCompanyProfileBody,
        response: { 200: companyProfile },
      },
    },
    controller.updateProfile,
  );

  app.put(
    '/companies/:id/logo',
    {
      config: { requiredPermission: 'company.edit' },
      schema: {
        tags: ['tenancy'],
        summary: 'Upload the company logo (PNG, JPEG or WebP, at most 1 MB)',
        consumes: ['multipart/form-data'],
        params: companyIdParams,
        response: { 200: companyProfile },
      },
    },
    controller.putLogo,
  );

  app.delete(
    '/companies/:id/logo',
    {
      config: { requiredPermission: 'company.edit' },
      schema: { tags: ['tenancy'], summary: 'Remove the company logo', params: companyIdParams, response: { 200: companyProfile } },
    },
    controller.deleteLogo,
  );

  app.get(
    '/companies/:id/logo',
    {
      config: { requiredPermission: 'company.view' },
      schema: { tags: ['tenancy'], summary: 'The company logo image', params: companyIdParams },
    },
    controller.getLogo,
  );

  // -------------------------------------------------------------- partners
  //
  // No `partners`/`cafirms` module key exists in HANDOFF §5.2's fixed
  // vocabulary (T-0209 open question 1) — these reuse `company.*`/`users.*`
  // per `docs/feature-roadmap.md` §6.1. The permission key is necessary,
  // never sufficient: `tenancy.service.ts`'s `callerReachesScope` containment
  // check is the real gate against a company-scope Business Owner (who also
  // holds `company.create`) minting a partner.

  app.get(
    '/partners',
    {
      config: { requiredPermission: 'company.view' },
      schema: { tags: ['tenancy'], summary: 'List partners reachable by the caller', querystring: listQuery, response: { 200: partnerListResponse } },
    },
    controller.listPartners,
  );

  app.get(
    '/partners/:id',
    {
      config: { requiredPermission: 'company.view' },
      schema: { tags: ['tenancy'], params: partnerIdParams, response: { 200: partnerResponse } },
    },
    controller.getPartner,
  );

  app.post(
    '/partners',
    {
      config: { requiredPermission: 'company.create' },
      schema: { tags: ['tenancy'], body: createPartnerBody, response: { 201: partnerResponse } },
    },
    controller.createPartner,
  );

  app.patch(
    '/partners/:id',
    {
      config: { requiredPermission: 'company.edit' },
      schema: { tags: ['tenancy'], params: partnerIdParams, body: updatePartnerBody, response: { 200: partnerResponse } },
    },
    controller.updatePartner,
  );

  // -------------------------------------------------------------- ca_firms

  app.get(
    '/ca-firms',
    {
      config: { requiredPermission: 'company.view' },
      schema: {
        tags: ['tenancy'],
        summary: 'List CA firms visible to the caller (RLS-scoped)',
        querystring: listQuery,
        response: { 200: caFirmListResponse },
      },
    },
    controller.listCaFirms,
  );

  app.get(
    '/ca-firms/:id',
    {
      config: { requiredPermission: 'company.view' },
      schema: { tags: ['tenancy'], params: caFirmIdParams, response: { 200: caFirmResponse } },
    },
    controller.getCaFirm,
  );

  app.post(
    '/ca-firms',
    {
      config: { requiredPermission: 'company.create' },
      schema: { tags: ['tenancy'], body: createCaFirmBody, response: { 201: caFirmResponse } },
    },
    controller.createCaFirm,
  );

  app.patch(
    '/ca-firms/:id',
    {
      config: { requiredPermission: 'company.edit' },
      schema: { tags: ['tenancy'], params: caFirmIdParams, body: updateCaFirmBody, response: { 200: caFirmResponse } },
    },
    controller.updateCaFirm,
  );
};
