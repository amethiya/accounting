import {
  firmReviewSettingsView,
  queueClientsQuery,
  queueClientsResponse,
  queueListQuery,
  queueListResponse,
  queueSummaryQuery,
  queueSummaryView,
  updateFirmReviewSettingsBody,
} from '@books/shared';

import * as controller from './review.queue.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * The practice review queue (T-1101), under `/api/v1/practice`, `X-Scope:
 * ca_firm:<id>` required. The route key is necessary, never sufficient: the
 * service adds the staff rule and the per-module `.view` filter (D1, D2), and
 * RLS sits underneath. The firm guard is a `preValidation` hook so a caller
 * outside firm scope gets a typed 403 before the query is parsed.
 */
export const reviewQueueRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['practice'];
  const preValidation = controller.firmGuard;

  app.get(
    '/practice/review-queue',
    {
      config: { requiredPermission: 'company.view' },
      preValidation,
      schema: { tags, summary: "The firm's cross-client review queue (keyset-paged)", querystring: queueListQuery, response: { 200: queueListResponse } },
    },
    controller.list,
  );

  app.get(
    '/practice/review-queue/summary',
    {
      config: { requiredPermission: 'company.view' },
      preValidation,
      schema: { tags, summary: 'Counts that drive the inbox header and the SLA highlight', querystring: queueSummaryQuery, response: { 200: queueSummaryView } },
    },
    controller.summary,
  );

  app.get(
    '/practice/review-queue/clients',
    {
      config: { requiredPermission: 'company.view' },
      preValidation,
      schema: { tags, summary: 'Client facet: reachable clients with their waiting counts', querystring: queueClientsQuery, response: { 200: queueClientsResponse } },
    },
    controller.clients,
  );

  app.get(
    '/practice/review-settings',
    {
      config: { requiredPermission: 'company.view' },
      preValidation,
      schema: { tags, summary: "The firm's review SLA threshold", response: { 200: firmReviewSettingsView } },
    },
    controller.getSettings,
  );

  app.put(
    '/practice/review-settings',
    {
      config: { requiredPermission: 'settings.edit' },
      preValidation,
      schema: { tags, summary: "Set the firm's review SLA threshold (optimistic)", body: updateFirmReviewSettingsBody, response: { 200: firmReviewSettingsView } },
    },
    controller.putSettings,
  );
};
