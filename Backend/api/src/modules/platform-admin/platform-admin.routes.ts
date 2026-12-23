import {
  adminBusinessList, adminBusinessQuery, adminFirmDetail, adminFirmList, adminFirmParams, adminFirmQuery, adminHome, adminUsageQuery, adminUsageView, adminUser, adminUserAction, adminUserList,
  adminUserParams, adminUserQuery,
} from '@books/shared';

import * as c from './platform-admin.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * M46: the admin portal's customers, people, money and use. Platform scope only (the controller checks it). A key the
 * caller lacks hides its part of an answer; see the contracts. Suspending a firm stays on `PATCH /ca-firms/:id`.
 */
export const platformAdminRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['platform'];
  const firms = { requiredPermission: 'company.view' } as const;
  app.get('/admin/home', { config: firms, schema: { tags, summary: 'What needs attention, and what the platform earns', response: { 200: adminHome } } }, c.home);
  app.get('/admin/firms', { config: firms, schema: { tags, summary: 'Accounting firms with their size, plan and activity', querystring: adminFirmQuery, response: { 200: adminFirmList } } }, c.listFirms);
  app.get('/admin/firms/:firmId', { config: firms, schema: { tags, summary: 'One accounting firm', params: adminFirmParams, response: { 200: adminFirmDetail } } }, c.getFirm);
  app.get('/admin/businesses', { config: firms, schema: { tags, summary: 'Businesses and who keeps their books', querystring: adminBusinessQuery, response: { 200: adminBusinessList } } }, c.listBusinesses);
  app.get('/admin/users', { config: { requiredPermission: 'users.view' }, schema: { tags, summary: 'Everyone with a sign-in', querystring: adminUserQuery, response: { 200: adminUserList } } }, c.listUsers);
  for (const action of adminUserAction.options) {
    app.post(`/admin/users/:userId/${action}`, { config: { requiredPermission: 'users.edit' }, schema: { tags, summary: `Sign-in: ${action}`, params: adminUserParams, response: { 200: adminUser } } }, c.actOnUser(action));
  }
  app.get('/admin/usage', { config: { requiredPermission: 'audit.view' }, schema: { tags, summary: 'Which parts of the app people use, counts only', querystring: adminUsageQuery, response: { 200: adminUsageView } } }, c.usage);
};
