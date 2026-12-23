import {
  companyGroupBody,
  companyGroupIdParams,
  companyGroupView,
  companyGroupsResponse,
  groupAdjustmentBody,
  groupAdjustmentParams,
  groupAdjustmentsResponse,
  groupCompanyOptionsQuery,
  groupCompanyOptionsResponse,
  groupReportQuery,
  groupReportView,
  updateCompanyGroupBody,
} from '@books/shared';

import * as controller from './consolidation.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** M25 - group reports. `reports.view` in the acting company opens the screen; the service checks every member company itself. */
export const consolidationRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['company-groups'];
  const preValidation = controller.companyGuard;
  const params = companyGroupIdParams;
  const requiredFeature = 'feature.group_reports' as const;

  app.get(
    '/company-groups',
    { config: { requiredPermission: 'reports.view', requiredFeature }, preValidation, schema: { tags, response: { 200: companyGroupsResponse } } },
    controller.list,
  );
  app.get(
    '/company-groups/company-options',
    { config: { requiredPermission: 'reports.view', requiredFeature }, preValidation, schema: { tags, querystring: groupCompanyOptionsQuery, response: { 200: groupCompanyOptionsResponse } } },
    controller.options,
  );
  app.post(
    '/company-groups',
    { config: { requiredPermission: 'reports.view', requiredFeature }, preValidation, schema: { tags, body: companyGroupBody, response: { 201: companyGroupView } } },
    controller.create,
  );
  app.put(
    '/company-groups/:id',
    { config: { requiredPermission: 'reports.view', requiredFeature }, preValidation, schema: { tags, params, body: updateCompanyGroupBody, response: { 200: companyGroupView } } },
    controller.update,
  );
  app.delete(
    '/company-groups/:id',
    { config: { requiredPermission: 'reports.view', requiredFeature }, preValidation, schema: { tags, params } },
    controller.remove,
  );
  app.get(
    '/company-groups/:id/report',
    { config: { requiredPermission: 'reports.view', requiredFeature }, preValidation, schema: { tags, params, querystring: groupReportQuery, response: { 200: groupReportView } } },
    controller.report,
  );
  app.get(
    '/company-groups/:id/adjustments',
    { config: { requiredPermission: 'reports.view', requiredFeature }, preValidation, schema: { tags, params, response: { 200: groupAdjustmentsResponse } } },
    controller.listAdjustments,
  );
  app.post(
    '/company-groups/:id/adjustments',
    { config: { requiredPermission: 'reports.view', requiredFeature }, preValidation, schema: { tags, params, body: groupAdjustmentBody, response: { 201: groupAdjustmentsResponse } } },
    controller.addAdjustment,
  );
  app.delete(
    '/company-groups/:id/adjustments/:adjustmentId',
    { config: { requiredPermission: 'reports.view', requiredFeature }, preValidation, schema: { tags, params: groupAdjustmentParams, response: { 200: groupAdjustmentsResponse } } },
    controller.removeAdjustment,
  );
};
