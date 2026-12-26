import {
  approvalRulesResponse,
  documentDefaultsResponse,
  numberSeriesSettingsView,
  printPreviewResponse,
  settingsView,
} from '@books/shared';
import type {
  ApprovalRuleBody,
  ApprovalRulesResponse,
  DocumentDefaultsResponse,
  NumberSeriesSettingsView,
  PrintPreviewBody,
  PrintPreviewResponse,
  PutDocumentDefaultsBody,
  PutEntryRulesBody,
  PutFeaturesBody,
  PutGeneralBody,
  PutPrintBody,
  PutReviewPolicyBody,
  SetTemplateBody,
  SetYearSeriesBody,
  SettingsView,
  UpdateApprovalRuleBody,
} from '@books/shared';
import type { z } from 'zod';

import { apiFetch } from './client.js';

/**
 * Company settings (T-0901 #1-#7) and number series (T-0902 #1-#3). Parsed with `@books/shared`
 * in dev builds only, the `companyProfile.ts` convention. The company is the session's active
 * company (the `X-Company-Id` header), never typed in (HANDOFF section 9.8).
 */

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) {
      throw new Error(`shared/api/settings.ts: ${what} did not match the shared schema: ${result.error.message}`);
    }
  }
  return raw as z.infer<S>;
}

export async function getSettings(signal?: AbortSignal): Promise<SettingsView> {
  const raw = await apiFetch<unknown>('/settings', { signal });
  return checked(settingsView, raw, 'GET /settings');
}

export async function getDocumentDefaults(signal?: AbortSignal): Promise<DocumentDefaultsResponse> {
  const raw = await apiFetch<unknown>('/settings/document-defaults', { signal });
  return checked(documentDefaultsResponse, raw, 'GET /settings/document-defaults');
}

async function putSection(path: string, body: unknown): Promise<SettingsView> {
  const raw = await apiFetch<unknown>(`/settings/${path}`, { method: 'PUT', body });
  return checked(settingsView, raw, `PUT /settings/${path}`);
}

export const putGeneral = (body: PutGeneralBody) => putSection('general', body);
export const putDocumentDefaults = (body: PutDocumentDefaultsBody) => putSection('document-defaults', body);
export const putEntryRules = (body: PutEntryRulesBody) => putSection('entry-rules', body);
export const putPrint = (body: PutPrintBody) => putSection('print', body);
export const putReviewPolicy = (body: PutReviewPolicyBody) => putSection('review-policy', body);
export const putFeatures = (body: PutFeaturesBody) => putSection('features', body);

export async function getNumberSeries(signal?: AbortSignal): Promise<NumberSeriesSettingsView> {
  const raw = await apiFetch<unknown>('/settings/number-series', { signal });
  return checked(numberSeriesSettingsView, raw, 'GET /settings/number-series');
}

export async function putSeriesTemplate(seriesKey: string, body: SetTemplateBody): Promise<NumberSeriesSettingsView> {
  const raw = await apiFetch<unknown>(`/settings/number-series/templates/${encodeURIComponent(seriesKey)}`, {
    method: 'PUT',
    body,
  });
  return checked(numberSeriesSettingsView, raw, 'PUT number-series template');
}

export async function putYearSeries(
  financialYearId: string,
  seriesKey: string,
  body: SetYearSeriesBody,
): Promise<NumberSeriesSettingsView> {
  const raw = await apiFetch<unknown>(
    `/settings/number-series/years/${encodeURIComponent(financialYearId)}/${encodeURIComponent(seriesKey)}`,
    { method: 'PUT', body },
  );
  return checked(numberSeriesSettingsView, raw, 'PUT number-series year');
}

/** A made-up invoice drawn with print choices that are not saved yet. */
export async function previewPrint(body: PrintPreviewBody, signal?: AbortSignal): Promise<PrintPreviewResponse> {
  const raw = await apiFetch<unknown>('/sales/print-preview', { method: 'POST', body, signal });
  return checked(printPreviewResponse, raw, 'POST /sales/print-preview');
}

/** M20 approval rules. Every write answers with the whole list. */
export async function getApprovalRules(signal?: AbortSignal): Promise<ApprovalRulesResponse> {
  const raw = await apiFetch<unknown>('/settings/approval-rules', { signal });
  return checked(approvalRulesResponse, raw, 'GET /settings/approval-rules');
}

export async function createApprovalRule(body: ApprovalRuleBody): Promise<ApprovalRulesResponse> {
  const raw = await apiFetch<unknown>('/settings/approval-rules', { method: 'POST', body });
  return checked(approvalRulesResponse, raw, 'POST /settings/approval-rules');
}

export async function updateApprovalRule(id: string, body: UpdateApprovalRuleBody): Promise<ApprovalRulesResponse> {
  const raw = await apiFetch<unknown>(`/settings/approval-rules/${encodeURIComponent(id)}`, { method: 'PUT', body });
  return checked(approvalRulesResponse, raw, 'PUT /settings/approval-rules');
}

export async function deleteApprovalRule(id: string): Promise<ApprovalRulesResponse> {
  const raw = await apiFetch<unknown>(`/settings/approval-rules/${encodeURIComponent(id)}`, { method: 'DELETE' });
  return checked(approvalRulesResponse, raw, 'DELETE /settings/approval-rules');
}

/**
 * Every key starts `['settings', <company key>]`, so the tenant cache drop on a context switch
 * (`QueryProvider`) removes the whole family, and two companies never share an entry.
 */
export const settingsKeys = {
  all: ['settings'] as const,
  company: (companyKey: string) => ['settings', companyKey] as const,
  main: (companyKey: string) => ['settings', companyKey, 'main'] as const,
  printPreview: (companyKey: string, body: object) => ['settings', companyKey, 'print-preview', body] as const,
  documentDefaults: (companyKey: string) => ['settings', companyKey, 'document-defaults'] as const,
  approvalRules: (companyKey: string) => ['settings', companyKey, 'approval-rules'] as const,
  numberSeries: (companyKey: string) => ['settings', companyKey, 'number-series'] as const,
};
