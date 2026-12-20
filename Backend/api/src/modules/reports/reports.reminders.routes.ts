import {
  reminderDetail,
  reminderIdParams,
  reminderListQuery,
  reminderListResponse,
  reminderPreviewBody,
  reminderPreviewResponse,
  reminderTemplateBody,
  reminderTemplateQuery,
  reminderTemplateView,
  reminderView,
  sendReminderBody,
} from '@books/shared';

import { companyGuard } from './reports.controller.js';
import * as controller from './reports.reminders.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Payment reminders (T-1712), under `/api/v1/payment-tracking/reminders`. Every `requiredPermission` is written
 * out literally (D7): sending declares `sales.share`, reading `reports.view`; the controller path also requires
 * `reports.view` and `sales.view`. No route takes a company id from the client.
 */
export const reportsRemindersRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['payment-tracking'];
  const preValidation = companyGuard;

  app.post(
    '/payment-tracking/reminders/preview',
    { config: { requiredPermission: 'sales.share' }, preValidation, schema: { tags, body: reminderPreviewBody, response: { 200: reminderPreviewResponse } } },
    controller.preview,
  );
  app.post(
    '/payment-tracking/reminders',
    { config: { requiredPermission: 'sales.share' }, preValidation, schema: { tags, body: sendReminderBody, response: { 202: reminderView } } },
    controller.send,
  );
  app.get(
    '/payment-tracking/reminders',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: reminderListQuery, response: { 200: reminderListResponse } } },
    controller.list,
  );
  // Q-RPT-02 A: the company's default wording. Registered before `/:id` (a static segment is never captured as an id).
  app.get(
    '/payment-tracking/reminders/template',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: reminderTemplateQuery, response: { 200: reminderTemplateView } } },
    controller.getTemplate,
  );
  app.put(
    '/payment-tracking/reminders/template',
    { config: { requiredPermission: 'settings.edit' }, preValidation, schema: { tags, body: reminderTemplateBody, response: { 200: reminderTemplateView } } },
    controller.putTemplate,
  );
  app.delete(
    '/payment-tracking/reminders/template',
    { config: { requiredPermission: 'settings.edit' }, preValidation, schema: { tags, querystring: reminderTemplateQuery } },
    controller.resetTemplate,
  );

  app.get(
    '/payment-tracking/reminders/:id',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, params: reminderIdParams, response: { 200: reminderDetail } } },
    controller.get,
  );
};
