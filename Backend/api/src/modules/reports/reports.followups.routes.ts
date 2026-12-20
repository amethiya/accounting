import {
  followUpBody,
  followUpCloseBody,
  followUpIdParams,
  followUpListQuery,
  followUpListResponse,
  followUpSummary,
  followUpUpdateBody,
  followUpView,
} from '@books/shared';

import { companyGuard } from './reports.controller.js';
import * as controller from './reports.followups.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Payment follow-ups (T-1712), under `/api/v1/payment-tracking`. Receivable routes declare `sales.edit`, payable
 * routes `purchase.edit` (D8); the service also requires `reports.view` and the side's view key. Reads declare
 * `reports.view`; rows of a side the caller cannot view are filtered out. No route takes a company id from the client.
 */
export const reportsFollowUpsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['payment-tracking'];
  const preValidation = companyGuard;

  app.get(
    '/payment-tracking/follow-ups',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, querystring: followUpListQuery, response: { 200: followUpListResponse } } },
    controller.list,
  );
  // Registered before any `:id` route: a static segment, never captured as an id.
  app.get(
    '/payment-tracking/follow-ups/summary',
    { config: { requiredPermission: 'reports.view' }, preValidation, schema: { tags, response: { 200: followUpSummary } } },
    controller.summary,
  );

  app.post(
    '/payment-tracking/receivables/follow-ups',
    { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, body: followUpBody, response: { 201: followUpView } } },
    controller.makeCreate('receivable'),
  );
  app.post(
    '/payment-tracking/payables/follow-ups',
    { config: { requiredPermission: 'purchase.edit' }, preValidation, schema: { tags, body: followUpBody, response: { 201: followUpView } } },
    controller.makeCreate('payable'),
  );
  app.put(
    '/payment-tracking/receivables/follow-ups/:id',
    { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: followUpIdParams, body: followUpUpdateBody, response: { 200: followUpView } } },
    controller.makeUpdate('receivable'),
  );
  app.put(
    '/payment-tracking/payables/follow-ups/:id',
    { config: { requiredPermission: 'purchase.edit' }, preValidation, schema: { tags, params: followUpIdParams, body: followUpUpdateBody, response: { 200: followUpView } } },
    controller.makeUpdate('payable'),
  );
  app.post(
    '/payment-tracking/receivables/follow-ups/:id/close',
    { config: { requiredPermission: 'sales.edit' }, preValidation, schema: { tags, params: followUpIdParams, body: followUpCloseBody, response: { 200: followUpView } } },
    controller.makeClose('receivable'),
  );
  app.post(
    '/payment-tracking/payables/follow-ups/:id/close',
    { config: { requiredPermission: 'purchase.edit' }, preValidation, schema: { tags, params: followUpIdParams, body: followUpCloseBody, response: { 200: followUpView } } },
    controller.makeClose('payable'),
  );
};
