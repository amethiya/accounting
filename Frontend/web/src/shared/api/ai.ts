import { aiClientAnswer, aiLatest, aiRun, aiStatus, applyAiBankLinesResult } from '@books/shared';
import type { AiAgreementBody, AiClientAnswer, AiFeature, AiLanguage, AiReminderLanguage, AiRun, AiStatus, AI_REMINDER_TONES } from '@books/shared';
import type { z } from 'zod';

import { apiFetch } from './client.js';

/**
 * AI help (M57). Every question answers at once with a waiting run; `getAiRun` is then asked until it is done or failed.
 * Checked against the shared schemas in dev builds only (the `files.ts` convention).
 */
const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) throw new Error(`shared/api/ai.ts: ${what} did not match the shared schema: ${result.error.message}`);
  }
  return raw as z.infer<S>;
}

const ask = async (path: string, body: object): Promise<AiRun> => checked(aiRun, await apiFetch<unknown>(path, { method: 'POST', body }), `POST ${path}`);

export async function getAiStatus(signal?: AbortSignal): Promise<AiStatus> {
  return checked(aiStatus, await apiFetch<unknown>('/ai/status', { signal }), 'GET /ai/status');
}
export async function setAiAgreement(body: AiAgreementBody): Promise<AiStatus> {
  return checked(aiStatus, await apiFetch<unknown>('/ai/agreement', { method: 'PUT', body }), 'PUT /ai/agreement');
}

export const askBillRead = (uploadId: string) => ask('/ai/bill-read', { uploadId });
export const askPhotoCheck = (uploadId: string) => ask('/ai/photo-check', { uploadId });
export const askSaleWords = (words: string) => ask('/ai/sale-words', { words });
export const askBankLines = () => ask('/ai/bank-lines', {});
export const askBooksCheck = (month: string, language: AiLanguage) => ask('/ai/books-check', { month, language });
export const askReminderText = (tone: (typeof AI_REMINDER_TONES)[number], language: AiReminderLanguage) => ask('/ai/reminder-text', { tone, language });
export const askBusinessNote = (language: AiLanguage) => ask('/ai/business-note', { language });
export const askClientQuestion = (question: string) => ask('/ai/client-question', { question });

export async function getAiRun(id: string, signal?: AbortSignal): Promise<AiRun> {
  return checked(aiRun, await apiFetch<unknown>(`/ai/runs/${encodeURIComponent(id)}`, { signal }), 'GET /ai/runs/:id');
}
export async function getLatestAiRun(feature: Extract<AiFeature, 'business_note' | 'books_check' | 'bank_lines'>, signal?: AbortSignal): Promise<AiRun | null> {
  return checked(aiLatest, await apiFetch<unknown>(`/ai/latest?feature=${feature}`, { signal }), 'GET /ai/latest').run;
}
export async function decideAiRun(id: string, decision: 'accepted' | 'dismissed'): Promise<void> {
  await apiFetch<unknown>(`/ai/runs/${encodeURIComponent(id)}/decision`, { method: 'POST', body: { decision } });
}
export async function applyAiBankLines(id: string, txnIds: string[]): Promise<number> {
  return checked(applyAiBankLinesResult, await apiFetch<unknown>(`/ai/runs/${encodeURIComponent(id)}/apply-bank-lines`, { method: 'POST', body: { txnIds } }), 'POST /ai/runs/:id/apply-bank-lines').placed;
}
export async function getAiClientAnswer(id: string, signal?: AbortSignal): Promise<AiClientAnswer> {
  return checked(aiClientAnswer, await apiFetch<unknown>(`/ai/client-answers/${encodeURIComponent(id)}`, { signal }), 'GET /ai/client-answers/:id');
}
