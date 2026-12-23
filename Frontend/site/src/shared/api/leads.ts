import type { WebsiteLeadCreateInput } from '@books/shared';

import { API_URL } from '../config/env.js';

export type SubmitResult = { ok: true } | { ok: false; reason: 'limited' | 'failed'; fields: Record<string, string> };

interface ErrorBody {
  error?: { fieldIssues?: Record<string, { code: string }[]> };
}

/** `POST /api/v1/public/website-leads` (T-5002). Never throws: a dead network is `failed`. */
export async function submitLead(body: WebsiteLeadCreateInput): Promise<SubmitResult> {
  try {
    const response = await fetch(`${API_URL}/public/website-leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (response.ok) return { ok: true };
    if (response.status === 429) return { ok: false, reason: 'limited', fields: {} };
    const issues = ((await response.json()) as ErrorBody).error?.fieldIssues ?? {};
    return { ok: false, reason: 'failed', fields: Object.fromEntries(Object.entries(issues).map(([k, v]) => [k, v[0]?.code ?? ''])) };
  } catch {
    return { ok: false, reason: 'failed', fields: {} };
  }
}
