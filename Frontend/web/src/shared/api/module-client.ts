import type { z } from 'zod';

import { apiFetch } from './client.js';
import type { ActingContext } from '../model/session.store.js';

/**
 * Typed calls for the specialist modules (fixed assets, loans, leads, payroll, projects, procurement, manufacturing,
 * shop billing, foreign currency). The response shape is the shared Zod schema's inferred type, checked against it in
 * dev builds only. The company is the session's active company (the `X-Company-Id` header), never a parameter;
 * a practice read passes its firm as `acting`.
 */
function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.output<S> {
  if (import.meta.env.DEV) {
    const result = schema.safeParse(raw);
    if (!result.success) throw new Error(`shared/api/module-client.ts: ${what} did not match the shared schema: ${result.error.message}`);
  }
  return raw as z.output<S>;
}

export async function moduleGet<S extends z.ZodTypeAny>(path: string, schema: S, params: object = {}, signal?: AbortSignal, acting?: ActingContext): Promise<z.output<S>> {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const qs = search.toString();
  return checked(schema, await apiFetch<unknown>(qs ? `${path}?${qs}` : path, { signal, ...(acting ? { acting } : {}) }), `GET ${path}`);
}

export async function moduleSend<S extends z.ZodTypeAny>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, schema: S, body?: unknown): Promise<z.output<S>> {
  return checked(schema, await apiFetch<unknown>(path, { method, ...(body !== undefined ? { body } : {}) }), `${method} ${path}`);
}
