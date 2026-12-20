import {
  paginated,
  recurringEndBody,
  recurringListQuery,
  recurringPauseBody,
  recurringProfileBody,
  recurringProfileDetail,
  recurringProfileView,
  recurringResumeBody,
  recurringRunNowBody,
  recurringRunNowResponse,
  salesIdParams,
  updateRecurringProfileBody,
} from '@books/shared';
import { z } from 'zod';

import { companyGuard } from './sales.documents.controller.js';
import * as controller from './sales.recurring.controller.js';
import './sales.guards.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Recurring invoices, `/api/v1/sales/recurring` (T-1306). Every route declares its `requiredPermission`
 * literally at the call site and takes no company id from the client (the company is the session's,
 * verified by the tenancy plugin).
 */
export const salesRecurringRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['sales'];
  const preValidation = companyGuard;
  const profile = z.object({ profile: recurringProfileView });

  app.get(
    '/sales/recurring',
    { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, querystring: recurringListQuery, response: { 200: paginated(recurringProfileView) } } },
    controller.list,
  );
  app.get(
    '/sales/recurring/:id',
    { config: { requiredPermission: 'sales.view' }, preValidation, schema: { tags, params: salesIdParams, response: { 200: recurringProfileDetail } } },
    controller.get,
  );
  app.post(
    '/sales/recurring',
    { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, body: recurringProfileBody, response: { 201: profile } } },
    controller.create,
  );
  app.put(
    '/sales/recurring/:id',
    { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: updateRecurringProfileBody, response: { 200: profile } } },
    controller.update,
  );
  app.post(
    '/sales/recurring/:id/pause',
    { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: recurringPauseBody, response: { 200: profile } } },
    controller.pause,
  );
  app.post(
    '/sales/recurring/:id/resume',
    { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: recurringResumeBody, response: { 200: profile } } },
    controller.resume,
  );
  app.post(
    '/sales/recurring/:id/end',
    { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: salesIdParams, body: recurringEndBody, response: { 200: profile } } },
    controller.end,
  );
  app.post(
    '/sales/recurring/:id/run-now',
    { config: { requiredPermission: 'sales.create' }, preValidation, schema: { tags, params: salesIdParams, body: recurringRunNowBody, response: { 200: recurringRunNowResponse } } },
    controller.runNow,
  );
};
