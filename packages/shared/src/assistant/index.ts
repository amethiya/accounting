import { z } from 'zod';

import { localeCode } from '../users/index.js';

/** M24 - the helper that answers "how do I…" from the app's own guides. Questions are answered and forgotten, never stored. */
export const ASSISTANT_QUESTION_MAX = 300;

export const askAssistantBody = z.object({ question: z.string().trim().min(2).max(ASSISTANT_QUESTION_MAX), language: localeCode }).strict();
export type AskAssistantBody = z.infer<typeof askAssistantBody>;

const assistantLink = z.object({ featureId: z.string(), title: z.string(), route: z.string().nullable() });

export const assistantAnswer = z.object({
  /** Null when no guide the person may use fits the question. */
  answer: assistantLink.extend({ reply: z.string(), steps: z.array(z.string()), tips: z.array(z.string()) }).nullable(),
  /** Other guides that may fit, best first. */
  others: z.array(assistantLink),
});
export type AssistantAnswer = z.infer<typeof assistantAnswer>;
