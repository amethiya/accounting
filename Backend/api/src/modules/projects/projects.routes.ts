import {
  paginated,
  projectBody,
  projectCandidateView,
  projectDetail,
  projectEntryBody,
  projectHoursQuery,
  projectHoursRow,
  projectInvoiceBody,
  projectListQuery,
  projectPersonBody,
  projectPersonUpdateBody,
  projectPersonView,
  projectProfitRow,
  projectTimeBody,
  projectTimeQuery,
  projectTimeUpdateBody,
  projectTimeView,
  projectUpdateBody,
  projectView,
  recordIdParams,
  recordListQuery,
} from '@books/shared';
import { z } from 'zod';

import * as controller from './projects.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** Job costing, under `/api/v1/projects`. Every route needs the company switch and names its permission literally. */
export const projectsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['projects'];
  const preValidation = controller.guard;
  const params = recordIdParams;

  app.get('/projects/people', { config: { requiredPermission: 'projects.view' }, preValidation, schema: { tags, response: { 200: z.object({ data: z.array(projectPersonView) }) } } }, controller.listPeople);
  app.post('/projects/people', { config: { requiredPermission: 'projects.approve' }, preValidation, schema: { tags, body: projectPersonBody, response: { 201: projectPersonView } } }, controller.createPerson);
  app.put('/projects/people/:id', { config: { requiredPermission: 'projects.approve' }, preValidation, schema: { tags, params, body: projectPersonUpdateBody, response: { 200: projectPersonView } } }, controller.updatePerson);

  app.get('/projects/time', { config: { requiredPermission: 'projects.view' }, preValidation, schema: { tags, querystring: projectTimeQuery, response: { 200: paginated(projectTimeView) } } }, controller.listTime);
  app.post('/projects/time', { config: { requiredPermission: 'projects.create' }, preValidation, schema: { tags, body: projectTimeBody, response: { 201: projectTimeView } } }, controller.createTime);
  app.put('/projects/time/:id', { config: { requiredPermission: 'projects.edit' }, preValidation, schema: { tags, params, body: projectTimeUpdateBody, response: { 200: projectTimeView } } }, controller.updateTime);
  app.post('/projects/time/:id/remove', { config: { requiredPermission: 'projects.edit' }, preValidation, schema: { tags, params, response: { 200: recordIdParams } } }, controller.removeTime);

  app.get('/projects/entries', { config: { requiredPermission: 'projects.edit' }, preValidation, schema: { tags, querystring: recordListQuery, response: { 200: paginated(projectCandidateView) } } }, controller.listCandidates);
  app.post('/projects/entries/:id/remove', { config: { requiredPermission: 'projects.edit' }, preValidation, schema: { tags, params, response: { 200: projectDetail } } }, controller.removeEntry);
  app.get('/projects/profit', { config: { requiredPermission: 'projects.view' }, preValidation, schema: { tags, response: { 200: z.object({ data: z.array(projectProfitRow) }) } } }, controller.profitReport);
  app.get('/projects/hours', { config: { requiredPermission: 'projects.view' }, preValidation, schema: { tags, querystring: projectHoursQuery, response: { 200: z.object({ data: z.array(projectHoursRow) }) } } }, controller.hoursReport);

  app.get('/projects', { config: { requiredPermission: 'projects.view' }, preValidation, schema: { tags, querystring: projectListQuery, response: { 200: paginated(projectView) } } }, controller.list);
  app.post('/projects', { config: { requiredPermission: 'projects.create' }, preValidation, schema: { tags, body: projectBody, response: { 201: projectDetail } } }, controller.create);
  app.get('/projects/:id', { config: { requiredPermission: 'projects.view' }, preValidation, schema: { tags, params, response: { 200: projectDetail } } }, controller.get);
  app.put('/projects/:id', { config: { requiredPermission: 'projects.edit' }, preValidation, schema: { tags, params, body: projectUpdateBody, response: { 200: projectDetail } } }, controller.update);
  app.post('/projects/:id/entries', { config: { requiredPermission: 'projects.edit' }, preValidation, schema: { tags, params, body: projectEntryBody, response: { 201: projectDetail } } }, controller.addEntry);
  app.post('/projects/:id/invoice', { config: { requiredPermission: 'projects.edit' }, preValidation, schema: { tags, params, body: projectInvoiceBody, response: { 201: z.object({ invoiceId: z.string().uuid() }) } } }, controller.invoice);
};
