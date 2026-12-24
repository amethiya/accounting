import {
  gstAnnualReturnParams,
  gstAnnualReturnView,
  gstDriftView,
  gstReturnListQuery,
  gstReturnListResponse,
  gstReturnParams,
  gstReturnPeriodView,
  saveGstAnnualReturnBody,
  transitionGstReturnBody,
} from '@books/shared';

import * as controller from './gst.periods.controller.js';
import { companyGuard } from './gst.settings.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** T-1908: return period status, snapshot and drift, under `/api/v1/gst`. `requiredPermission` is literal at each call site. */
export const gstPeriodsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['gst'];
  const preValidation = companyGuard;
  const params = gstReturnParams;

  app.get('/gst/returns', { config: { requiredPermission: 'gst.view' }, preValidation, schema: { tags, querystring: gstReturnListQuery, response: { 200: gstReturnListResponse } } }, controller.list);
  app.get('/gst/returns/:type/:period', { config: { requiredPermission: 'gst.view' }, preValidation, schema: { tags, params, response: { 200: gstReturnPeriodView } } }, controller.get);
  app.get('/gst/returns/:type/:period/drift', { config: { requiredPermission: 'gst.view' }, preValidation, schema: { tags, params, response: { 200: gstDriftView } } }, controller.drift);
  app.put('/gst/annual-returns/:fy', { config: { requiredPermission: 'gst.edit' }, preValidation, schema: { tags, summary: 'Record where the yearly return stands', params: gstAnnualReturnParams, body: saveGstAnnualReturnBody, response: { 200: gstAnnualReturnView } } }, controller.saveAnnual);
  app.post('/gst/returns/:type/:period/prepare', { config: { requiredPermission: 'gst.edit' }, preValidation, schema: { tags, params, body: transitionGstReturnBody, response: { 200: gstReturnPeriodView } } }, controller.prepare);
  app.post('/gst/returns/:type/:period/unprepare', { config: { requiredPermission: 'gst.edit' }, preValidation, schema: { tags, params, body: transitionGstReturnBody, response: { 200: gstReturnPeriodView } } }, controller.unprepare);
  app.post('/gst/returns/:type/:period/file', { config: { requiredPermission: 'gst.approve' }, preValidation, schema: { tags, params, body: transitionGstReturnBody, response: { 200: gstReturnPeriodView } } }, controller.file);
  app.post('/gst/returns/:type/:period/reopen', { config: { requiredPermission: 'gst.approve' }, preValidation, schema: { tags, params, body: transitionGstReturnBody, response: { 200: gstReturnPeriodView } } }, controller.reopen);
};
