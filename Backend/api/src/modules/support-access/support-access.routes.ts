import {
  companySupportAccessIdParams,
  companySupportAccessList,
  companySupportAccessParams,
  requestSupportAccessBody,
  supportAccess,
  supportAccessIdParams,
  supportAccessList,
  supportAccessQuery,
} from '@books/shared';

import * as controller from './support-access.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * M46: support access with consent. Asking is support work (`tasks.*` at platform scope); answering is managing who may
 * reach the company (`users.edit`). The key is necessary, never sufficient: the service also checks which side is calling.
 */
export const supportAccessRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['support-access'];
  app.get(
    '/admin/support-access',
    { config: { requiredPermission: 'tasks.view' }, schema: { tags, summary: 'Requests to look at a company, and what became of them', querystring: supportAccessQuery, response: { 200: supportAccessList } } },
    controller.listForPlatform,
  );
  app.post(
    '/admin/support-access',
    { config: { requiredPermission: 'tasks.create' }, schema: { tags, summary: 'Ask a company for read-only access', body: requestSupportAccessBody, response: { 201: supportAccess } } },
    controller.requestAccess,
  );
  app.post(
    '/admin/support-access/:accessId/end',
    { config: { requiredPermission: 'tasks.edit' }, schema: { tags, summary: 'Withdraw my request, or end my access early', params: supportAccessIdParams, response: { 200: supportAccess } } },
    controller.finishOwn,
  );

  app.get(
    '/companies/:id/support-access',
    { config: { requiredPermission: 'users.view' }, schema: { tags, summary: 'Who from support asked to see these books, and when they could', params: companySupportAccessParams, querystring: supportAccessQuery, response: { 200: companySupportAccessList } } },
    controller.listForCompany,
  );
  for (const [action, handler, summary] of [
    ['approve', controller.approve, 'Let this person read the books for 24 hours'],
    ['decline', controller.decline, 'Say no to a request'],
    ['end', controller.endForCompany, 'End support access now'],
  ] as const) {
    app.post(
      `/companies/:id/support-access/:accessId/${action}`,
      { config: { requiredPermission: 'users.edit' }, schema: { tags, summary, params: companySupportAccessIdParams, response: { 200: supportAccess } } },
      handler,
    );
  }
};
