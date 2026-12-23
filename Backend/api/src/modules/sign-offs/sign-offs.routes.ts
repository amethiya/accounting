import { approveSignOffBody, askSignOffBody, askSignOffChangesBody, practiceSignOffListQuery, signOffChoices, signOffDetailView, signOffIdParams, signOffListQuery, signOffListResponse, signOffPreview, signOffSubject } from '@books/shared';

import * as c from './sign-offs.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import { firmGuard } from '../ca-workspace/ca-workspace.controller.js';
import { companyGuard } from '../client-requests/client-requests.controller.js';

/**
 * Sign-off of final figures. `/sign-offs/*` is one company (`X-Company-Id`): the accountant asks there and the customer
 * answers there. `portal.edit` keeps the figures from people who only send papers. `/practice/sign-offs` is the firm's list.
 */
export const signOffRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['sign-offs'];
  const company = (requiredPermission: PermissionKey) => ({ config: { requiredPermission }, preValidation: companyGuard });
  const ok = { 200: signOffDetailView };

  app.get('/sign-offs', { ...company('portal.edit'), schema: { tags, querystring: signOffListQuery, response: { 200: signOffListResponse } } }, c.list);
  app.get('/sign-offs/choices', { ...company('portal.approve'), schema: { tags, response: { 200: signOffChoices } } }, c.choices);
  app.get('/sign-offs/preview', { ...company('portal.approve'), schema: { tags, querystring: signOffSubject, response: { 200: signOffPreview } } }, c.preview);
  app.post('/sign-offs', { ...company('portal.approve'), schema: { tags, body: askSignOffBody, response: { 201: signOffDetailView } } }, c.ask);
  app.get('/sign-offs/:id', { ...company('portal.edit'), schema: { tags, params: signOffIdParams, response: ok } }, c.detail);
  app.post('/sign-offs/:id/approve', { ...company('portal.edit'), schema: { tags, params: signOffIdParams, body: approveSignOffBody, response: ok } }, c.approve);
  app.post('/sign-offs/:id/ask-changes', { ...company('portal.edit'), schema: { tags, params: signOffIdParams, body: askSignOffChangesBody, response: ok } }, c.askChanges);
  app.post('/sign-offs/:id/cancel', { ...company('portal.approve'), schema: { tags, params: signOffIdParams, response: ok } }, c.cancel);

  app.get('/practice/sign-offs', { config: { requiredPermission: 'portal.edit' }, preValidation: firmGuard, schema: { tags, querystring: practiceSignOffListQuery, response: { 200: signOffListResponse } } }, c.practiceList);
};
