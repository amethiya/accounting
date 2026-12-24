import type { AiProblem, AiProvider, AiTier } from '@books/shared';

import type { JsonSchema } from './ai.schema.js';
import { env } from '../../config/env.js';

/**
 * The AI companies. The only file that knows their addresses and how each wants to be asked. Plain HTTP for all of them, so
 * changing company is a setting, not new code. Tests and local trials point AI_API_URL at a stand-in server.
 */
export type AiPart = { text: string } | { file: { contentType: string; base64: string; name: string } };

export interface AiConnection {
  provider: AiProvider;
  baseUrl: string | null;
  key: string;
}
export interface AiAsk {
  model: string;
  tier: AiTier;
  system: string;
  parts: AiPart[];
  schema: JsonSchema;
  maxTokens: number;
  timeoutMs?: number;
}
export interface AiTokens {
  input: number;
  output: number;
}
export interface AiReply {
  json: unknown;
  tokens: AiTokens;
}

/** `retry`: the same question may well work in a moment. Tokens are paid for even when the answer is of no use. */
export class AiCallError extends Error {
  constructor(
    readonly problem: AiProblem,
    readonly retry = false,
    readonly tokens: AiTokens = { input: 0, output: 0 },
  ) {
    super(`The AI company did not answer: ${problem}.`);
  }
}

const TIMEOUT_MS = 280_000;
const HOME: Record<Exclude<AiProvider, 'other'>, string> = {
  claude: 'https://api.anthropic.com/v1',
  bedrock_in: 'https://bedrock-runtime.ap-south-1.amazonaws.com/anthropic/v1',
  openai: 'https://api.openai.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
};
const homeOf = (c: AiConnection): string => env.AI_API_URL ?? (c.provider === 'other' ? (c.baseUrl ?? '').replace(/\/+$/, '') : HOME[c.provider]);

type Json = Record<string, unknown>;
const at = (value: unknown, ...path: (string | number)[]): unknown => path.reduce<unknown>((v, k) => (v !== null && typeof v === 'object' ? (v as Json)[k] : undefined), value);
const count = (value: unknown): number => (typeof value === 'number' && value > 0 ? Math.round(value) : 0);
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** What went wrong, from the status and the company's own error code. The text itself is never kept: it may repeat what was sent. */
function problemOf(status: number, body: string): AiCallError {
  const says = (pattern: RegExp) => pattern.test(body);
  if (status === 402 || says(/insufficient_quota|credit balance|billing_error/i)) return new AiCallError('credit');
  if (status === 401 || status === 403 || (status === 400 && says(/API[_ ]key/i))) return new AiCallError('key');
  if (status === 413 || says(/request_too_large|too long|context_length_exceeded|exceeds .{0,40}(maximum|limit)|too large/i)) return new AiCallError('too_large');
  if (status === 429 || status >= 500) return new AiCallError('busy', true);
  if (status === 404 || says(/model/i)) return new AiCallError('model');
  return new AiCallError('unexpected');
}

async function post(url: string, headers: Record<string, string>, body: unknown, timeoutMs = TIMEOUT_MS): Promise<unknown> {
  let res: Response;
  let text: string;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs), redirect: 'error' });
    text = await res.text();
  } catch {
    throw new AiCallError('unreachable', true);
  }
  if (!res.ok) throw problemOf(res.status, text.slice(0, 5000));
  try {
    return JSON.parse(text);
  } catch {
    throw new AiCallError('unexpected');
  }
}

function read(text: unknown, tokens: AiTokens): AiReply {
  if (typeof text !== 'string') throw new AiCallError('unreadable', false, tokens);
  try {
    return { json: JSON.parse(text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '')) as unknown, tokens };
  } catch {
    throw new AiCallError('unreadable', false, tokens);
  }
}

// ------------------------------------------------------------------ Claude, directly or on Amazon's servers in India

/** Models that take the `effort` setting. */
const THINKING_CLAUDE = /(haiku|sonnet|opus|fable)-5/;

async function askClaude(c: AiConnection, ask: AiAsk): Promise<AiReply> {
  const content = ask.parts.map((p) => {
    if ('text' in p) return { type: 'text', text: p.text };
    const source = { type: 'base64', media_type: p.file.contentType, data: p.file.base64 };
    return { type: p.file.contentType === 'application/pdf' ? 'document' : 'image', source };
  });
  const version = c.provider === 'bedrock_in' ? '2026-10-21' : '2023-06-01';
  const answer = await post(`${homeOf(c)}/messages`, { 'x-api-key': c.key, 'anthropic-version': version }, {
    model: ask.model,
    max_tokens: ask.maxTokens,
    system: ask.system,
    messages: [{ role: 'user', content }],
    output_config: { ...(THINKING_CLAUDE.test(ask.model) ? { effort: ask.tier === 'small' ? 'low' : 'medium' } : {}), format: { type: 'json_schema', schema: ask.schema } },
  }, ask.timeoutMs);
  const tokens = { input: count(at(answer, 'usage', 'input_tokens')), output: count(at(answer, 'usage', 'output_tokens')) };
  const stop = at(answer, 'stop_reason');
  if (stop === 'refusal') throw new AiCallError('declined', false, tokens);
  if (stop === 'max_tokens') throw new AiCallError('too_large', false, tokens);
  const text = listOf(at(answer, 'content')).filter((b) => at(b, 'type') === 'text').at(-1);
  return read(stop === 'schema_enforcement_failed' ? undefined : at(text, 'text'), tokens);
}

// ------------------------------------------------------------------ Gemini

async function askGemini(c: AiConnection, ask: AiAsk): Promise<AiReply> {
  const parts = ask.parts.map((p) => ('text' in p ? { text: p.text } : { inlineData: { mimeType: p.file.contentType, data: p.file.base64 } }));
  const answer = await post(`${homeOf(c)}/models/${encodeURIComponent(ask.model)}:generateContent`, { 'x-goog-api-key': c.key }, {
    contents: [{ role: 'user', parts }],
    systemInstruction: { parts: [{ text: ask.system }] },
    generationConfig: { maxOutputTokens: ask.maxTokens, responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: ask.schema } } },
  }, ask.timeoutMs);
  const tokens = { input: count(at(answer, 'usageMetadata', 'promptTokenCount')), output: count(at(answer, 'usageMetadata', 'candidatesTokenCount')) + count(at(answer, 'usageMetadata', 'thoughtsTokenCount')) };
  const finish = at(answer, 'candidates', 0, 'finishReason');
  if (finish === 'MAX_TOKENS') throw new AiCallError('too_large', false, tokens);
  if (at(answer, 'promptFeedback', 'blockReason') !== undefined || (finish !== undefined && finish !== 'STOP')) throw new AiCallError('declined', false, tokens);
  const text = listOf(at(answer, 'candidates', 0, 'content', 'parts'))
    .filter((p) => at(p, 'thought') !== true)
    .map((p) => at(p, 'text'))
    .filter((x) => typeof x === 'string')
    .join('');
  return read(text || undefined, tokens);
}

// ------------------------------------------------------------------ ChatGPT, and every company that answers the same way

async function askOpenAi(c: AiConnection, ask: AiAsk): Promise<AiReply> {
  const content = ask.parts.map((p) => {
    if ('text' in p) return { type: 'text', text: p.text };
    const data = `data:${p.file.contentType};base64,${p.file.base64}`;
    return p.file.contentType === 'application/pdf' ? { type: 'file', file: { filename: 'paper.pdf', file_data: data } } : { type: 'image_url', image_url: { url: data } };
  });
  // OpenAI's thinking models refuse the older name of this limit; most of the others know only that one.
  const limit = c.provider === 'openai' ? { max_completion_tokens: ask.maxTokens } : { max_tokens: ask.maxTokens };
  const answer = await post(`${homeOf(c)}/chat/completions`, { Authorization: `Bearer ${c.key}` }, {
    model: ask.model,
    ...limit,
    messages: [
      { role: 'system', content: ask.system },
      { role: 'user', content },
    ],
    response_format: { type: 'json_schema', json_schema: { name: 'answer', schema: ask.schema, strict: true } },
  }, ask.timeoutMs);
  const tokens = { input: count(at(answer, 'usage', 'prompt_tokens')), output: count(at(answer, 'usage', 'completion_tokens')) };
  const choice = at(answer, 'choices', 0);
  if (at(choice, 'finish_reason') === 'length') throw new AiCallError('too_large', false, tokens);
  if (at(choice, 'finish_reason') === 'content_filter' || typeof at(choice, 'message', 'refusal') === 'string') throw new AiCallError('declined', false, tokens);
  return read(at(choice, 'message', 'content'), tokens);
}

const ASK: Record<AiProvider, (c: AiConnection, ask: AiAsk) => Promise<AiReply>> = { claude: askClaude, bedrock_in: askClaude, gemini: askGemini, openai: askOpenAi, other: askOpenAi };

export const askProvider = (c: AiConnection, ask: AiAsk): Promise<AiReply> => ASK[c.provider](c, ask);
