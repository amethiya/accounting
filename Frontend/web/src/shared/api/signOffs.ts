import { signOffChoices, signOffDetailView, signOffListResponse, signOffPreview } from '@books/shared';
import type { AskSignOffBody, PracticeSignOffListQuery, SignOffKind, SignOffListQuery } from '@books/shared';
import type { z } from 'zod';

import { apiFetch } from './client.js';

/** Typed calls for sign-off. Checked against the shared schemas in dev builds only (the `files.ts` convention). */
function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (import.meta.env.DEV) {
    const result = schema.safeParse(raw);
    if (!result.success) throw new Error(`shared/api/signOffs.ts: ${what} did not match the shared schema: ${result.error.message}`);
  }
  return raw as z.infer<S>;
}

function withQuery(path: string, query: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== '') params.set(key, String(value));
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}
const one = (id: string, step = ''): string => `/sign-offs/${encodeURIComponent(id)}${step}`;

export async function listSignOffs(companyId: string, query: Partial<SignOffListQuery>, signal?: AbortSignal) {
  return checked(signOffListResponse, await apiFetch<unknown>(withQuery('/sign-offs', query), { companyId, signal }), 'GET /sign-offs');
}

export async function listFirmSignOffs(firmId: string, query: Partial<PracticeSignOffListQuery>, signal?: AbortSignal) {
  return checked(signOffListResponse, await apiFetch<unknown>(withQuery('/practice/sign-offs', query), { acting: { kind: 'scope', scopeType: 'ca_firm', scopeId: firmId }, signal }), 'GET /practice/sign-offs');
}

export async function getSignOff(companyId: string, id: string, signal?: AbortSignal) {
  return checked(signOffDetailView, await apiFetch<unknown>(one(id), { companyId, signal }), 'GET /sign-offs/:id');
}

export async function getSignOffChoices(companyId: string, signal?: AbortSignal) {
  return checked(signOffChoices, await apiFetch<unknown>('/sign-offs/choices', { companyId, signal }), 'GET /sign-offs/choices');
}

export async function previewSignOff(companyId: string, subject: { kind: SignOffKind; period: string }, signal?: AbortSignal) {
  return checked(signOffPreview, await apiFetch<unknown>(withQuery('/sign-offs/preview', subject), { companyId, signal }), 'GET /sign-offs/preview');
}

export async function askSignOff(companyId: string, body: AskSignOffBody) {
  return checked(signOffDetailView, await apiFetch<unknown>('/sign-offs', { method: 'POST', body, companyId }), 'POST /sign-offs');
}

export async function approveSignOff(companyId: string, id: string) {
  return checked(signOffDetailView, await apiFetch<unknown>(one(id, '/approve'), { method: 'POST', body: { checked: true }, companyId }), 'POST /sign-offs/:id/approve');
}

export async function askSignOffChanges(companyId: string, id: string, note: string) {
  return checked(signOffDetailView, await apiFetch<unknown>(one(id, '/ask-changes'), { method: 'POST', body: { note }, companyId }), 'POST /sign-offs/:id/ask-changes');
}

export async function cancelSignOff(companyId: string, id: string) {
  return checked(signOffDetailView, await apiFetch<unknown>(one(id, '/cancel'), { method: 'POST', companyId }), 'POST /sign-offs/:id/cancel');
}
