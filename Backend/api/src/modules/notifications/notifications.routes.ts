import {
  notificationIdParams,
  notificationListQuery,
  notificationListResponse,
  notificationPreferencesView,
  notificationUnreadCountView,
  notificationView,
  phoneBody,
  updateNotificationPreferencesBody,
} from '@books/shared';
import { z } from 'zod';

import * as controller from './notifications.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * T-2601 - the signed-in user's own alerts and choices. All `selfService` (Q-ROLE-06): every row is found by the session's
 * user id, on top of forced RLS, and no company header is needed because one bell covers every company the user works in.
 */
export const notificationsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['notifications'];
  const config = { selfService: true };

  app.get('/notifications', { config, schema: { tags, querystring: notificationListQuery, response: { 200: notificationListResponse } } }, controller.list);
  // Static segments first, so none is ever read as an id.
  app.get('/notifications/unread-count', { config, schema: { tags, response: { 200: notificationUnreadCountView } } }, controller.unreadCount);
  app.get('/notifications/preferences', { config, schema: { tags, response: { 200: notificationPreferencesView } } }, controller.preferences);
  app.put(
    '/notifications/preferences',
    { config, schema: { tags, body: updateNotificationPreferencesBody, response: { 200: notificationPreferencesView } } },
    controller.updatePreferences,
  );
  // T-6102: the phone this session is on.
  app.put('/notifications/phone', { config, schema: { tags, body: phoneBody, response: { 204: z.void() } } }, controller.savePhone);
  app.delete('/notifications/phone', { config, schema: { tags, response: { 204: z.void() } } }, controller.removePhone);
  app.post('/notifications/read-all', { config, schema: { tags, response: { 204: z.void() } } }, controller.readAll);
  app.post('/notifications/:id/read', { config, schema: { tags, params: notificationIdParams, response: { 200: notificationView } } }, controller.read);
};
