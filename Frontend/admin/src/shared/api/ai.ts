import { aiLatest, aiRun, aiSettingsView, aiTestResult, aiUsageView } from '@books/shared';
import type { AiRun, AiSettingsBody, AiSettingsView, AiTestResult, AiUsageView } from '@books/shared';

import { apiFetch } from './client.js';

const read = (path: string, signal?: AbortSignal) => apiFetch<unknown>(path, signal ? { signal } : {});

/** AI help (M57): the AI company, its key, the limits and what it cost. The key goes in and never comes back. */
export async function getAiSettings(signal?: AbortSignal): Promise<AiSettingsView> {
  return aiSettingsView.parse(await read('/admin/ai/settings', signal));
}
export async function saveAiSettings(body: AiSettingsBody): Promise<AiSettingsView> {
  return aiSettingsView.parse(await apiFetch<unknown>('/admin/ai/settings', { method: 'PUT', body }));
}
export async function setAiKey(key: string): Promise<AiSettingsView> {
  return aiSettingsView.parse(await apiFetch<unknown>('/admin/ai/key', { method: 'PUT', body: { key } }));
}
export async function removeAiKey(): Promise<AiSettingsView> {
  return aiSettingsView.parse(await apiFetch<unknown>('/admin/ai/key', { method: 'DELETE' }));
}
export async function switchAi(on: boolean): Promise<AiSettingsView> {
  return aiSettingsView.parse(await apiFetch<unknown>('/admin/ai/switch', { method: 'PUT', body: { on } }));
}
export async function testAi(): Promise<AiTestResult> {
  return aiTestResult.parse(await apiFetch<unknown>('/admin/ai/test', { method: 'POST' }));
}
export async function getAiUsage(signal?: AbortSignal): Promise<AiUsageView> {
  return aiUsageView.parse(await read('/admin/ai/usage', signal));
}

/** "What to improve next": asked once, then looked up until the answer is there. */
export async function askImproveNote(): Promise<AiRun> {
  return aiRun.parse(await apiFetch<unknown>('/admin/ai/improve-note', { method: 'POST' }));
}
export async function getLatestImproveNote(signal?: AbortSignal): Promise<AiRun | null> {
  return aiLatest.parse(await read('/ai/latest?feature=improve_note', signal)).run;
}
