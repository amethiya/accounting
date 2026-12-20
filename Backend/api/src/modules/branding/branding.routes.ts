import {
  brandAssignRequest,
  brandCreateRequest,
  brandDetail,
  brandIdParams,
  brandListQuery,
  brandListResponse,
  brandUpdateRequest,
  brandValidateRequest,
  brandValidateResponse,
  brandVersionRequest,
} from '@books/shared';

import * as controller from './branding.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * T-2301: brand management under /branding/brands. Permission keys `branding.*`; platform-only actions are enforced
 * in the service (a partner admin gets TENANCY_SCOPE_FORBIDDEN), and the RLS update policy limits partner scope to its own row.
 */
export const brandingRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['branding'];
  const params = brandIdParams;

  app.get('/branding/brands', { config: { requiredPermission: 'branding.view' }, schema: { tags, summary: 'List brands', querystring: brandListQuery, response: { 200: brandListResponse } } }, controller.list);
  // Registered before the `:id` routes so "validate" is never read as an id.
  app.post(
    '/branding/brands/validate',
    { config: { requiredPermission: 'branding.view' }, schema: { tags, summary: 'Validate a brand draft without saving', body: brandValidateRequest, response: { 200: brandValidateResponse } } },
    controller.validate,
  );
  app.get('/branding/brands/:id', { config: { requiredPermission: 'branding.view' }, schema: { tags, summary: 'Brand detail', params, response: { 200: brandDetail } } }, controller.get);
  app.post('/branding/brands', { config: { requiredPermission: 'branding.create' }, schema: { tags, summary: 'Create a brand as a copy', body: brandCreateRequest, response: { 201: brandDetail } } }, controller.create);
  app.put('/branding/brands/:id', { config: { requiredPermission: 'branding.edit' }, schema: { tags, summary: 'Update a brand', params, body: brandUpdateRequest, response: { 200: brandDetail } } }, controller.update);
  app.post('/branding/brands/:id/assign', { config: { requiredPermission: 'branding.edit' }, schema: { tags, summary: 'Assign a brand to a partner (or unassign)', params, body: brandAssignRequest, response: { 200: brandDetail } } }, controller.assign);
  app.post('/branding/brands/:id/archive', { config: { requiredPermission: 'branding.delete' }, schema: { tags, summary: 'Archive an unassigned brand', params, body: brandVersionRequest, response: { 200: brandDetail } } }, controller.archive);
  app.post('/branding/brands/:id/restore', { config: { requiredPermission: 'branding.delete' }, schema: { tags, summary: 'Restore an archived brand', params, body: brandVersionRequest, response: { 200: brandDetail } } }, controller.restore);

  for (const kind of ['logo', 'favicon'] as const) {
    app.put(
      `/branding/brands/:id/${kind}`,
      { config: { requiredPermission: 'branding.edit' }, schema: { tags, summary: `Upload the brand ${kind}`, params, consumes: ['multipart/form-data'], response: { 200: brandDetail } } },
      controller.uploadHandler(kind),
    );
    app.delete(
      `/branding/brands/:id/${kind}`,
      { config: { requiredPermission: 'branding.edit' }, schema: { tags, summary: `Remove the uploaded brand ${kind}`, params, response: { 200: brandDetail } } },
      controller.removeAssetHandler(kind),
    );
  }
};
