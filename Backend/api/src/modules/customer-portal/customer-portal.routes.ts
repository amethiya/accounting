import {
  bulkCustomerLoginBody,
  bulkCustomerLoginResponse,
  companyMonthListBody,
  createCustomerLoginBody,
  customerLoginList,
  customerLoginParams,
  customerLoginSecret,
  customerLoginView,
  customerSizeBody,
  customerSizeResponse,
  firmMonthList,
  firmMonthListView,
  markMonthBody,
  portalContentQuery,
  portalDownloadBody,
  portalMonthsView,
  portalStatusBody,
  portalStatusResponse,
  portalSummaryView,
  portalUploadIdParams,
  portalUploadListQuery,
  portalUploadListResponse,
  portalUploadResponse,
  portalUploadView,
  portalUseBody,
  practiceCustomerListQuery,
  practiceCustomerListResponse,
  practiceMonthListQuery,
  practiceMonthListResponse,
  practiceUploadListQuery,
  practiceUploadListResponse,
  remindMonthBody,
  remindMonthResponse,
} from '@books/shared';

import * as c from './customer-portal.controller.js';
import * as m from './customer-portal.months.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import { firmGuard } from '../ca-workspace/ca-workspace.controller.js';
import { companyGuard } from '../client-requests/client-requests.controller.js';

/**
 * The customer portal. `/portal/*` is one company's papers (`X-Company-Id`), used by the customer and, inside that
 * customer, by the accountant. `/practice/portal/*` is the accountant's view over all customers (`X-Scope: ca_firm:<id>`).
 */
export const customerPortalRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['customer-portal'];
  const company = (requiredPermission: PermissionKey) => ({ config: { requiredPermission }, preValidation: companyGuard });
  const firm = (requiredPermission: PermissionKey) => ({ config: { requiredPermission }, preValidation: firmGuard });

  app.get('/portal/summary', { ...company('portal.view'), schema: { tags, response: { 200: portalSummaryView } } }, c.summary);
  app.get('/portal/uploads', { ...company('portal.view'), schema: { tags, querystring: portalUploadListQuery, response: { 200: portalUploadListResponse } } }, c.list);
  app.post('/portal/uploads', { ...company('portal.create'), schema: { tags, consumes: ['multipart/form-data'], response: { 201: portalUploadResponse } } }, c.upload);
  app.get('/portal/uploads/:id/content', { ...company('portal.view'), schema: { tags, params: portalUploadIdParams, querystring: portalContentQuery } }, c.content);
  app.post('/portal/uploads/download', { ...company('portal.view'), schema: { tags, body: portalDownloadBody } }, c.download);
  app.post('/portal/uploads/status', { ...company('portal.approve'), schema: { tags, body: portalStatusBody, response: { 200: portalStatusResponse } } }, c.mark);
  app.post('/portal/uploads/:id/use', { ...company('portal.approve'), schema: { tags, params: portalUploadIdParams, body: portalUseBody, response: { 200: portalUploadView } } }, c.use);
  app.delete('/portal/uploads/:id', { ...company('portal.create'), schema: { tags, params: portalUploadIdParams } }, c.remove);

  app.get('/portal/months', { ...company('portal.view'), schema: { tags, response: { 200: portalMonthsView } } }, m.months);
  app.post('/portal/months/mark', { ...company('portal.create'), schema: { tags, body: markMonthBody, response: { 200: portalMonthsView } } }, m.mark);
  app.put('/portal/month-list', { ...company('portal.approve'), schema: { tags, body: companyMonthListBody, response: { 200: portalMonthsView } } }, m.setCompanyList);

  app.get('/practice/portal/months', { ...firm('portal.view'), schema: { tags, querystring: practiceMonthListQuery, response: { 200: practiceMonthListResponse } } }, m.practiceMonths);
  app.post('/practice/portal/months/remind', { ...firm('portal.approve'), schema: { tags, body: remindMonthBody, response: { 200: remindMonthResponse } } }, m.remind);
  app.get('/practice/portal/month-list', { ...firm('portal.view'), schema: { tags, response: { 200: firmMonthListView } } }, m.firmList);
  app.put('/practice/portal/month-list', { ...firm('portal.share'), schema: { tags, body: firmMonthList, response: { 200: firmMonthListView } } }, m.saveFirmList);

  app.get('/practice/portal/uploads', { ...firm('portal.view'), schema: { tags, querystring: practiceUploadListQuery, response: { 200: practiceUploadListResponse } } }, c.practiceUploads);
  app.post('/practice/portal/uploads/download', { ...firm('portal.view'), schema: { tags, body: portalDownloadBody } }, c.practiceDownload);
  app.get('/practice/portal/customers', { ...firm('portal.view'), schema: { tags, querystring: practiceCustomerListQuery, response: { 200: practiceCustomerListResponse } } }, c.customers);
  app.put('/practice/portal/customers/size', { ...firm('portal.edit'), schema: { tags, body: customerSizeBody, response: { 200: customerSizeResponse } } }, c.setSize);
  app.get('/practice/portal/customers/:companyId/logins', { ...firm('portal.view'), schema: { tags, params: customerLoginParams, response: { 200: customerLoginList } } }, c.logins);
  app.post('/practice/portal/customers/:companyId/logins', { ...firm('portal.share'), schema: { tags, params: customerLoginParams, body: createCustomerLoginBody, response: { 201: customerLoginSecret } } }, c.createLogin);
  app.post('/practice/portal/logins/bulk', { ...firm('portal.share'), schema: { tags, body: bulkCustomerLoginBody, response: { 200: bulkCustomerLoginResponse } } }, c.createLogins);
  app.post('/practice/portal/logins/:id/reset-password', { ...firm('portal.share'), schema: { tags, params: portalUploadIdParams, response: { 200: customerLoginSecret } } }, c.resetPassword);
  app.post('/practice/portal/logins/:id/turn-off', { ...firm('portal.share'), schema: { tags, params: portalUploadIdParams, response: { 200: customerLoginView } } }, c.turnOff);
  app.post('/practice/portal/logins/:id/turn-on', { ...firm('portal.share'), schema: { tags, params: portalUploadIdParams, response: { 200: customerLoginView } } }, c.turnOn);
};
