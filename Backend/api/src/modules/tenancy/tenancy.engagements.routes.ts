import {
  accessEntry,
  accessList,
  accessListQuery,
  accessParams,
  bulkClientsBody,
  bulkClientsResult,
  companyIdPathParams,
  createClientBody,
  engagement,
  engagementList,
  engagementListQuery,
  engagementParams,
  firmIdParams,
  linkClientBody,
  setStaffBody,
} from '@books/shared';

import * as controller from './tenancy.engagements.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * T-0601 WP-B — engagements, staff assignment and the client's access screen
 * (endpoints 6–14). Registered from app.ts alongside `tenancyRoutes`. The
 * permission key is necessary, never sufficient: `tenancy.engagements.service`
 * checks the acting scope against `:firmId` (firm routes) or requires the
 * client side (`via` company/platform) for the access routes.
 */
export const tenancyEngagementRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/ca-firms/:firmId/clients',
    {
      config: { requiredPermission: 'company.view' },
      schema: {
        tags: ['practice'],
        summary: "List a CA firm's client engagements (assigned-only without firm-wide reach)",
        params: firmIdParams,
        querystring: engagementListQuery,
        response: { 200: engagementList },
      },
    },
    controller.listFirmClients,
  );

  app.post(
    '/ca-firms/:firmId/clients',
    {
      config: { requiredPermission: 'company.create' },
      schema: {
        tags: ['practice'],
        summary: 'Create a new client company for a CA firm (company, masters and engagement in one transaction)',
        params: firmIdParams,
        body: createClientBody,
        response: { 201: engagement },
      },
    },
    controller.createClient,
  );

  app.post(
    '/ca-firms/:firmId/clients/bulk',
    {
      config: { requiredPermission: 'company.create' },
      schema: {
        tags: ['practice'],
        summary: 'Check, then create, many client companies at once (all or none)',
        params: firmIdParams,
        body: bulkClientsBody,
        response: { 200: bulkClientsResult },
      },
    },
    controller.bulkCreateClients,
  );

  app.post(
    '/ca-firms/:firmId/clients/link',
    {
      config: { requiredPermission: 'company.edit' },
      schema: {
        tags: ['practice'],
        summary: 'Link an existing company to a CA firm (partner or platform only)',
        params: firmIdParams,
        body: linkClientBody,
        response: { 200: engagement, 201: engagement },
      },
    },
    controller.linkClient,
  );

  app.post(
    '/ca-firms/:firmId/clients/:engagementId/end',
    {
      config: { requiredPermission: 'company.edit' },
      schema: { tags: ['practice'], summary: 'End an engagement', params: engagementParams, response: { 200: engagement } },
    },
    controller.endEngagement,
  );

  app.put(
    '/ca-firms/:firmId/clients/:engagementId/staff',
    {
      config: { requiredPermission: 'users.edit' },
      schema: {
        tags: ['practice'],
        summary: "Replace the firm users assigned to a client's engagement",
        params: engagementParams,
        body: setStaffBody,
        response: { 200: engagement },
      },
    },
    controller.setEngagementStaff,
  );

  app.get(
    '/companies/:id/access',
    {
      config: { requiredPermission: 'users.view' },
      schema: {
        tags: ['practice'],
        summary: 'Which CA firms and staff can reach this company (client side only)',
        params: companyIdPathParams,
        querystring: accessListQuery,
        response: { 200: accessList },
      },
    },
    controller.listAccess,
  );

  app.post(
    '/companies/:id/access/:engagementId/revoke',
    {
      config: { requiredPermission: 'users.edit' },
      schema: { tags: ['practice'], summary: "Revoke a CA firm's access (immediate)", params: accessParams, response: { 200: accessEntry } },
    },
    controller.revokeAccess,
  );

  app.post(
    '/companies/:id/access/:engagementId/restore',
    {
      config: { requiredPermission: 'users.edit' },
      schema: { tags: ['practice'], summary: 'Restore a revoked CA firm engagement', params: accessParams, response: { 200: accessEntry } },
    },
    controller.restoreAccess,
  );
};
