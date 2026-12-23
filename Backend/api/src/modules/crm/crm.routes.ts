import {
  leadFollowUpView,
  leadActivityBody,
  leadBoard,
  leadBody,
  leadConvertBody,
  leadDetail,
  leadListQuery,
  leadReport,
  leadReportQuery,
  leadStageBody,
  leadStageMoveBody,
  leadStageUpdateBody,
  leadStageView,
  leadUpdateBody,
  leadView,
  paginated,
  recordIdParams,
  refView,
} from '@books/shared';
import { z } from 'zod';

import * as controller from './crm.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** Sales leads, under `/api/v1/crm`. Every route needs the company switch and names its permission literally. */
export const crmRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['crm'];
  const preValidation = controller.guard;
  const params = recordIdParams;

  app.get('/crm/stages', { config: { requiredPermission: 'crm.view' }, preValidation, schema: { tags, response: { 200: z.object({ data: z.array(leadStageView) }) } } }, controller.stages);
  app.post('/crm/stages', { config: { requiredPermission: 'crm.approve' }, preValidation, schema: { tags, body: leadStageBody, response: { 201: leadStageView } } }, controller.createStage);
  app.put('/crm/stages/:id', { config: { requiredPermission: 'crm.approve' }, preValidation, schema: { tags, params, body: leadStageUpdateBody, response: { 200: leadStageView } } }, controller.updateStage);
  app.get('/crm/people', { config: { requiredPermission: 'crm.view' }, preValidation, schema: { tags, response: { 200: z.object({ data: z.array(refView) }) } } }, controller.people);
  app.get('/crm/board', { config: { requiredPermission: 'crm.view' }, preValidation, schema: { tags, response: { 200: leadBoard } } }, controller.board);
  app.get('/crm/report', { config: { requiredPermission: 'crm.view' }, preValidation, schema: { tags, querystring: leadReportQuery, response: { 200: leadReport } } }, controller.report);
  app.get(
    '/crm/follow-ups',
    { config: { requiredPermission: 'crm.view' }, preValidation, schema: { tags, querystring: leadListQuery.pick({ mine: true }), response: { 200: z.object({ data: z.array(leadFollowUpView) }) } } },
    controller.followUps,
  );
  app.post('/crm/follow-ups/:id/done', { config: { requiredPermission: 'crm.edit' }, preValidation, schema: { tags, params, response: { 200: leadDetail } } }, controller.finishActivity);

  app.get('/crm/leads', { config: { requiredPermission: 'crm.view' }, preValidation, schema: { tags, querystring: leadListQuery, response: { 200: paginated(leadView) } } }, controller.list);
  app.post('/crm/leads', { config: { requiredPermission: 'crm.create' }, preValidation, schema: { tags, body: leadBody, response: { 201: leadDetail } } }, controller.create);
  app.get('/crm/leads/:id', { config: { requiredPermission: 'crm.view' }, preValidation, schema: { tags, params, response: { 200: leadDetail } } }, controller.get);
  app.put('/crm/leads/:id', { config: { requiredPermission: 'crm.edit' }, preValidation, schema: { tags, params, body: leadUpdateBody, response: { 200: leadDetail } } }, controller.update);
  app.post('/crm/leads/:id/stage', { config: { requiredPermission: 'crm.edit' }, preValidation, schema: { tags, params, body: leadStageMoveBody, response: { 200: leadDetail } } }, controller.moveStage);
  app.post('/crm/leads/:id/convert', { config: { requiredPermission: 'crm.edit' }, preValidation, schema: { tags, params, body: leadConvertBody, response: { 200: leadDetail } } }, controller.convert);
  app.post('/crm/leads/:id/activities', { config: { requiredPermission: 'crm.edit' }, preValidation, schema: { tags, params, body: leadActivityBody, response: { 201: leadDetail } } }, controller.addActivity);
};
