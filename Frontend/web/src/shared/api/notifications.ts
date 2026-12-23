import {
  notificationListResponse,
  notificationPreferencesView,
  notificationUnreadCountView,
  notificationView,
} from '@books/shared';
import type {
  NotificationListResponse,
  NotificationPreferencesView,
  NotificationView,
  UpdateNotificationPreferencesBody,
} from '@books/shared';
import type { z } from 'zod';

import { apiFetch } from './client.js';

/**
 * Typed calls for alerts (T-2601). They belong to the signed-in user, not to a company, so every call goes out with
 * `acting: null`: one bell covers every company, and it keeps working while the user switches between them.
 * Checked against the shared schemas in dev builds only (the `review.ts` convention).
 */
const OWN = { acting: null } as const;

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) {
      throw new Error(`shared/api/notifications.ts: ${what} did not match the shared schema: ${result.error.message}`);
    }
  }
  return raw as z.infer<S>;
}

export const notificationKeys = {
  all: ['notifications'] as const,
  list: (unread: boolean, pageSize: number) => ['notifications', 'list', { unread, pageSize }] as const,
  unreadCount: ['notifications', 'unread-count'] as const,
  preferences: ['notification-preferences'] as const,
};

export async function listNotifications(params: { page: number; pageSize: number; unread: boolean }, signal?: AbortSignal): Promise<NotificationListResponse> {
  const qs = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize) });
  if (params.unread) qs.set('unread', 'true');
  return checked(notificationListResponse, await apiFetch<unknown>(`/notifications?${qs.toString()}`, { signal, ...OWN }), 'GET /notifications');
}

export async function getUnreadNotificationCount(signal?: AbortSignal): Promise<number> {
  return checked(notificationUnreadCountView, await apiFetch<unknown>('/notifications/unread-count', { signal, ...OWN }), 'GET /notifications/unread-count').unread;
}

/** Marks one alert read and returns it, so an email link that only knows the id learns where it opens. */
export async function readNotification(id: string): Promise<NotificationView> {
  return checked(notificationView, await apiFetch<unknown>(`/notifications/${encodeURIComponent(id)}/read`, { method: 'POST', ...OWN }), 'POST /notifications/:id/read');
}

export async function readAllNotifications(): Promise<void> {
  await apiFetch<unknown>('/notifications/read-all', { method: 'POST', ...OWN });
}

export async function getNotificationPreferences(signal?: AbortSignal): Promise<NotificationPreferencesView> {
  return checked(notificationPreferencesView, await apiFetch<unknown>('/notifications/preferences', { signal, ...OWN }), 'GET /notifications/preferences');
}

export async function updateNotificationPreferences(body: UpdateNotificationPreferencesBody): Promise<NotificationPreferencesView> {
  return checked(notificationPreferencesView, await apiFetch<unknown>('/notifications/preferences', { method: 'PUT', body, ...OWN }), 'PUT /notifications/preferences');
}
