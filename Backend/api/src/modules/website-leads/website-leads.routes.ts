import {
  websiteLead,
  websiteLeadAccepted,
  websiteLeadCreate,
  websiteLeadListQuery,
  websiteLeadListResponse,
  websiteLeadParams,
  websiteLeadStatusUpdate,
} from '@books/shared';

import * as controller from './website-leads.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** The one public write in the API, so its per-IP limit is far below the global one. */
const PUBLIC_LEAD_LIMIT = { max: 5, timeWindow: '10 minutes' };

/**
 * T-5002: the public website's demo form, and the platform team's list of what came in. `tasks.*` is the key platform staff
 * and support already hold for following up requests; the controller limits it to platform scope.
 */
export const websiteLeadsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['website'];
  const params = websiteLeadParams;

  app.post(
    '/public/website-leads',
    {
      config: { public: true, rateLimit: PUBLIC_LEAD_LIMIT },
      schema: { tags, summary: 'Ask for a demo (public)', body: websiteLeadCreate, response: { 201: websiteLeadAccepted } },
    },
    controller.submit,
  );
  app.get(
    '/platform/website-leads',
    { config: { requiredPermission: 'tasks.view' }, schema: { tags, summary: 'Demo requests from the website', querystring: websiteLeadListQuery, response: { 200: websiteLeadListResponse } } },
    controller.list,
  );
  app.patch(
    '/platform/website-leads/:id',
    { config: { requiredPermission: 'tasks.edit' }, schema: { tags, summary: 'Move a demo request along', params, body: websiteLeadStatusUpdate, response: { 200: websiteLead } } },
    controller.changeStatus,
  );
  app.delete('/platform/website-leads/:id', { config: { requiredPermission: 'tasks.edit' }, schema: { tags, summary: 'Delete a demo request for good', params } }, controller.remove);
};
