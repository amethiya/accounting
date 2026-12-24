import { addGstRuleBody, gstRulesResponse, gstUqcCodesResponse } from '@books/shared';
import type { AddGstRuleBody, GstRulesResponse, GstUqcCode } from '@books/shared';

import { apiFetch } from './client.js';

/** `GET /api/v1/platform/gst-rules` (T-1901 D8): every rule with its current value and full history. */
export async function getGstRules(signal?: AbortSignal): Promise<GstRulesResponse> {
  const raw = await apiFetch<unknown>('/platform/gst-rules', signal ? { signal } : {});
  return gstRulesResponse.parse(raw);
}

/** `POST /api/v1/platform/gst-rules`: append an effective-dated value (never an edit). Returns the refreshed list. */
export async function addGstRule(body: AddGstRuleBody): Promise<GstRulesResponse> {
  const raw = await apiFetch<unknown>('/platform/gst-rules', { method: 'POST', body: addGstRuleBody.parse(body) });
  return gstRulesResponse.parse(raw);
}

/** `GET /api/v1/platform/uqc-codes`: the seeded, read-only UQC list. */
export async function getUqcCodes(signal?: AbortSignal): Promise<GstUqcCode[]> {
  const raw = await apiFetch<unknown>('/platform/uqc-codes', signal ? { signal } : {});
  return gstUqcCodesResponse.parse(raw).items;
}

export type { AddGstRuleBody, GstRulesResponse, GstUqcCode };
