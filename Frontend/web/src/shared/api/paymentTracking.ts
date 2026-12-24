import {
  followUpListResponse,
  followUpSummary,
  followUpView,
  reminderDetail,
  reminderListResponse,
  reminderPreviewResponse,
  reminderTemplateView,
  reminderView,
} from '@books/shared';
import type {
  FollowUpBody,
  FollowUpCloseBody,
  FollowUpListQuery,
  FollowUpSummary,
  FollowUpUpdateBody,
  FollowUpView,
  OutstandingSide,
  ReminderDetail,
  ReminderListQuery,
  ReminderPreviewResponse,
  ReminderTemplateBody,
  ReminderTemplateView,
  ReminderView,
  SendReminderBody,
} from '@books/shared';
import type { z } from 'zod';

import { assertAccountingShape, buildAccountingQuery } from './accounting.js';
import { apiFetch } from './client.js';

/**
 * Typed calls for payment tracking reminders and follow-ups (T-1712 #1-#12). The company comes from the session's tenant
 * context through `apiFetch` (X-Company-Id), never from a parameter. Money stays a decimal string.
 */

const BASE = '/payment-tracking';

export const paymentTrackingKeys = {
  all: (companyKey: string) => ['payment-tracking', companyKey] as const,
  reminders: (companyKey: string, params: object) => ['payment-tracking', companyKey, 'reminders', params] as const,
  reminder: (companyKey: string, id: string) => ['payment-tracking', companyKey, 'reminder', id] as const,
  template: (companyKey: string, locale: string) => ['payment-tracking', companyKey, 'template', locale] as const,
  followUps: (companyKey: string, params: object) => ['payment-tracking', companyKey, 'follow-ups', params] as const,
  summary: (companyKey: string) => ['payment-tracking', companyKey, 'follow-up-summary'] as const,
};

async function request<T>(path: string, schema: z.ZodTypeAny, options: Parameters<typeof apiFetch>[1] = {}): Promise<T> {
  const data = await apiFetch<T>(path, options);
  assertAccountingShape(`${options.method ?? 'GET'} ${path}`, schema, data);
  return data;
}

export const previewReminder = (partyId: string, signal?: AbortSignal) =>
  request<ReminderPreviewResponse>(`${BASE}/reminders/preview`, reminderPreviewResponse, { method: 'POST', body: { partyId }, signal });

export const sendReminder = (body: SendReminderBody) =>
  request<ReminderView>(`${BASE}/reminders`, reminderView, { method: 'POST', body });

export const listReminders = (query: Partial<ReminderListQuery>, signal?: AbortSignal) =>
  request<z.infer<typeof reminderListResponse>>(`${BASE}/reminders${buildAccountingQuery(query)}`, reminderListResponse, { signal });

export const getReminder = (id: string, signal?: AbortSignal) =>
  request<ReminderDetail>(`${BASE}/reminders/${encodeURIComponent(id)}`, reminderDetail, { signal });

export const getReminderTemplate = (locale: string, signal?: AbortSignal) =>
  request<ReminderTemplateView>(`${BASE}/reminders/template${buildAccountingQuery({ locale })}`, reminderTemplateView, { signal });

export const putReminderTemplate = (body: ReminderTemplateBody) =>
  request<ReminderTemplateView>(`${BASE}/reminders/template`, reminderTemplateView, { method: 'PUT', body });

export const resetReminderTemplate = (locale: string) =>
  apiFetch<void>(`${BASE}/reminders/template${buildAccountingQuery({ locale })}`, { method: 'DELETE' });

export const listFollowUps = (query: Partial<FollowUpListQuery>, signal?: AbortSignal) =>
  request<z.infer<typeof followUpListResponse>>(`${BASE}/follow-ups${buildAccountingQuery(query)}`, followUpListResponse, { signal });

export const getFollowUpSummary = (signal?: AbortSignal) =>
  request<FollowUpSummary>(`${BASE}/follow-ups/summary`, followUpSummary, { signal });

const SIDE_PATH: Record<OutstandingSide, string> = { receivable: 'receivables', payable: 'payables' };

export const createFollowUp = (side: OutstandingSide, body: FollowUpBody) =>
  request<FollowUpView>(`${BASE}/${SIDE_PATH[side]}/follow-ups`, followUpView, { method: 'POST', body });

export const updateFollowUp = (side: OutstandingSide, id: string, body: FollowUpUpdateBody) =>
  request<FollowUpView>(`${BASE}/${SIDE_PATH[side]}/follow-ups/${encodeURIComponent(id)}`, followUpView, { method: 'PUT', body });

export const closeFollowUp = (side: OutstandingSide, id: string, body: FollowUpCloseBody) =>
  request<FollowUpView>(`${BASE}/${SIDE_PATH[side]}/follow-ups/${encodeURIComponent(id)}/close`, followUpView, { method: 'POST', body });
