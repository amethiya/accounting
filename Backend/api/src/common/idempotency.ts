
import { idempotencyKeyHeader } from '@books/shared';
import type { FastifyRequest } from 'fastify';
import { createHash } from 'node:crypto';

import { AppError } from './errors.js';

export interface IdempotencyInput {
  key: string;
  hash: string;
}

/** The same content always gives the same text, whatever the order of its fields. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** An optional `Idempotency-Key` header and the hash of the body (same key, other content is a mismatch). */
export function idempotencyOf(request: FastifyRequest): IdempotencyInput | undefined {
  const raw = request.headers['idempotency-key'];
  if (raw === undefined) return undefined;
  const parsed = idempotencyKeyHeader.safeParse(typeof raw === 'string' ? raw : undefined);
  if (!parsed.success) throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { 'idempotency-key': [{ code: 'FORMAT_INVALID' }] } });
  return { key: parsed.data, hash: createHash('sha256').update(canonical(request.body)).digest('hex') };
}
