import { idempotencyKeyHeader, type SalesDocumentListQuery } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createHash } from 'node:crypto';

import * as core from './sales.documents.service.js';
import * as salesReview from './sales.review.js';
import type { SalesCtx, SalesTypeSpec } from './sales.types.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import * as reviewService from '../review/review.service.js';

/**
 * T-1302 D1: HTTP translation for sales documents. The decisions taken here are the ones a
 * route's single `requiredPermission` cannot express (the second key for `post: true`, the
 * review gates, the idempotency key); the rules live in the services. `makeSalesDocumentController`
 * builds the handlers every type shares (list, detail, update, discard); T-1304 and T-1305 call it
 * for their types and add their own create and issue handlers.
 */

/** Pre-validation shared by every sales route: a company scope is required. */
export async function companyGuard(request: FastifyRequest): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
}

/** The review engine's context, which resolves permissions against the ADMITTING assignment (T-0601 D4). */
export async function salesCtxOf(request: FastifyRequest): Promise<SalesCtx> {
  await companyGuard(request);
  const tenancy = request.tenancy!;
  return reviewService.buildReviewCtx({
    client: request.pg!,
    companyId: tenancy.companyId!,
    userId: request.auth!.userId,
    ip: request.ip,
    requestId: request.id,
    tenancy,
  });
}

export const policyCtxOf = (ctx: SalesCtx): reviewService.PolicyCtx => ({ client: ctx.client, companyId: ctx.companyId, via: ctx.via });

/** A second key on top of the route's own; fail-closed (a missing key denies). */
export function requireKey(ctx: SalesCtx, key: PermissionKey): void {
  reviewService.requireKey(ctx, key);
}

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

/** An optional `Idempotency-Key` header and the hash of the canonicalised body (same key, other content is a mismatch). */
export function idempotencyOf(request: FastifyRequest): { key: string; hash: string } | undefined {
  const raw = request.headers['idempotency-key'];
  if (raw === undefined) return undefined;
  const parsed = idempotencyKeyHeader.safeParse(typeof raw === 'string' ? raw : undefined);
  if (!parsed.success) throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { 'idempotency-key': [{ code: 'FORMAT_INVALID' }] } });
  return { key: parsed.data, hash: createHash('sha256').update(canonical(request.body)).digest('hex') };
}

interface IdParams {
  id: string;
}

export function makeSalesDocumentController(spec: SalesTypeSpec) {
  return {
    async list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const ctx = await salesCtxOf(request);
      await reply.status(HTTP_STATUS.OK).send(await core.list(ctx, spec, request.query as SalesDocumentListQuery));
    },

    async get(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const ctx = await salesCtxOf(request);
      await reply.status(HTTP_STATUS.OK).send(await core.getDetail(ctx, spec, (request.params as IdParams).id));
    },

    /** `sales.edit`: replaces every line of a draft at the version the caller saw. */
    async update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const ctx = await salesCtxOf(request);
      const { id } = request.params as IdParams;
      const { expectedVersion, ...body } = request.body as core.SalesBody & { expectedVersion: number };
      await salesReview.updateDraft(ctx, spec, id, body, expectedVersion);
      const document = await core.getDetail(ctx, spec, id);
      await reply.status(HTTP_STATUS.OK).send({ document, warnings: document.issues.warnings });
    },

    async discard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
      const ctx = await salesCtxOf(request);
      const { id } = request.params as IdParams;
      await salesReview.assertNotUnderReview(ctx, spec, id);
      await core.discardDraft(ctx, spec, id, (request.body as { expectedVersion: number }).expectedVersion);
      await reply.status(HTTP_STATUS.OK).send({ document: await core.getDetail(ctx, spec, id) });
    },
  };
}
