import { assistantAnswer } from '@books/shared';
import type { AskAssistantBody, AssistantAnswer } from '@books/shared';

import { apiFetch } from './client.js';

/** M24 helper client. The shape is checked in dev and test builds only. */
export async function askAssistant(body: AskAssistantBody): Promise<AssistantAnswer> {
  const raw = await apiFetch<unknown>('/assistant/ask', { method: 'POST', body });
  if (import.meta.env.DEV) {
    const result = assistantAnswer.safeParse(raw);
    if (!result.success) throw new Error(`shared/api/assistant.ts: POST /assistant/ask did not match the shared schema. ${result.error.message}`);
  }
  return raw as AssistantAnswer;
}
