import { idempotencyKeyHeader, type CreateExpenseBody, type ExpenseListQuery, type ExpensePostBody, type ExpenseVoidBody, type UpdateExpenseBody } from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createHash } from 'node:crypto';

import * as core from './expenses.documents.service.js';
import * as expensesReview from './expenses.review.js';
import type { ExpensesCtx } from './expenses.types.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';

/**
 * T-1503: HTTP translation for expenses. The decisions a route's single `requiredPermission` cannot express
 * live here (the second key for `post: true`, the review gates, the idempotency key, `confirmed`); the rules
 * live in the service. No business logic.
 */
const TYPE = 'expense';

interface IdParams {
  id: string;
}

/** Pre-validation shared by every expenses route: a company scope is required. */
export async function companyGuard(request: FastifyRequest): Promise<void> {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  if (request.tenancy.companyId === null) throw new AppError('TENANCY_COMPANY_REQUIRED');
}

/** The review engine's context, which resolves permissions against the ADMITTING assignment (T-0601 D4). */
export async function expensesCtxOf(request: FastifyRequest): Promise<ExpensesCtx> {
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

const policyCtxOf = (ctx: ExpensesCtx): reviewService.PolicyCtx => ({ client: ctx.client, companyId: ctx.companyId, via: ctx.via });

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
function idempotencyOf(request: FastifyRequest): { key: string; hash: string } | undefined {
  const raw = request.headers['idempotency-key'];
  if (raw === undefined) return undefined;
  const parsed = idempotencyKeyHeader.safeParse(typeof raw === 'string' ? raw : undefined);
  if (!parsed.success) throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { 'idempotency-key': [{ code: 'FORMAT_INVALID' }] } });
  return { key: parsed.data, hash: createHash('sha256').update(canonical(request.body)).digest('hex') };
}

export async function defaults(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await core.getDefaults(ctx));
}

export async function list(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await core.list(ctx, request.query as ExpenseListQuery));
}

export async function get(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  await reply.status(HTTP_STATUS.OK).send(await core.getDetail(ctx, (request.params as IdParams).id));
}

/** `expenses.create`; `post: true` also needs `expenses.approve`, the direct-post gate (D5) and `confirmed: true`. */
export async function create(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  const { post: shouldPost, confirmed, ...body } = request.body as CreateExpenseBody;
  if (shouldPost) {
    reviewService.requireKey(ctx, 'expenses.approve');
    await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), TYPE);
    if (confirmed !== true) throw new AppError('REVIEW_NOT_CONFIRMED');
  }
  const created = await core.createDraft(ctx, body, { idempotency: idempotencyOf(request) });
  if (created.replayed) {
    const expense = await core.getDetail(ctx, created.id);
    await reply.status(HTTP_STATUS.OK).send({ expense, warnings: expense.issues.warnings });
    return;
  }
  if (shouldPost) await reviewService.assertNoApprovalRule(policyCtxOf(ctx), TYPE, created.id);
  const warnings = shouldPost ? (await core.post(ctx, created.id, { expectedVersion: 1 })).warnings : undefined;
  const expense = await core.getDetail(ctx, created.id);
  await reply.status(HTTP_STATUS.CREATED).send({ expense, warnings: warnings ?? expense.issues.warnings });
}

/** `expenses.edit`: replaces every line of a draft at the version the caller saw. */
export async function update(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  const { id } = request.params as IdParams;
  const { expectedVersion, ...body } = request.body as UpdateExpenseBody;
  await expensesReview.updateDraft(ctx, id, body, expectedVersion);
  const expense = await core.getDetail(ctx, id);
  await reply.status(HTTP_STATUS.OK).send({ expense, warnings: expense.issues.warnings });
}

/** `expenses.approve`, the direct-post gate and `confirmed: true` (REVIEW_NOT_CONFIRMED otherwise, T-4206 D4). */
export async function post(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  const { id } = request.params as IdParams;
  const { expectedVersion, confirmed } = request.body as ExpensePostBody;
  if (confirmed !== true) throw new AppError('REVIEW_NOT_CONFIRMED');
  await expensesReview.assertNotUnderReview(ctx, id);
  await reviewService.assertDirectPostAllowed(policyCtxOf(ctx), TYPE);
  await reviewService.assertNoApprovalRule(policyCtxOf(ctx), TYPE, id);
  const { warnings } = await core.post(ctx, id, { expectedVersion });
  await reply.status(HTTP_STATUS.OK).send({ expense: await core.getDetail(ctx, id), warnings });
}

export async function discard(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  const { id } = request.params as IdParams;
  await expensesReview.assertNotUnderReview(ctx, id);
  await core.discardDraft(ctx, id, (request.body as { expectedVersion: number }).expectedVersion);
  await reply.status(HTTP_STATUS.OK).send({ expense: await core.getDetail(ctx, id) });
}

/** `expenses.delete`; a posted change in a practice-controlled company is the managing firm's (D7). */
export async function voidExpense(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await expensesCtxOf(request);
  const { id } = request.params as IdParams;
  await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), TYPE);
  const { warnings } = await core.voidExpense(ctx, id, request.body as ExpenseVoidBody);
  await reply.status(HTTP_STATUS.OK).send({ expense: await core.getDetail(ctx, id), warnings });
}
