import type { PlanCreateRequest, PlanListQuery, PlanListResponse, PlanStatusRequest, PlanUpdateRequest, PlanView } from '@books/shared';

import type { BillingCtx } from './billing.types.js';
import * as repo from './plans.repository.js';
import { sellableBy } from './subscriptions.entitlements.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOnAcrossScopes } from '../audit/audit.service.js';

/** T-2201: the plans a seller offers. Changing a plan changes it for everyone on it; a new price applies from the next bill. */
export function toPlanView(row: repo.PlanRow): PlanView {
  return {
    id: row.id,
    ownerType: row.owner_type,
    ownerId: row.owner_id,
    code: row.code,
    name: row.name,
    description: row.description,
    audience: row.audience,
    billingCycle: row.billing_cycle,
    basePrice: row.base_price,
    pricePerClient: row.price_per_client,
    currency: row.currency,
    trialDays: row.trial_days,
    isPublic: row.is_public,
    sortOrder: row.sort_order,
    status: row.status,
    features: row.features,
    limits: Object.entries(row.limits).map(([key, value]) => ({ key, value: Number(value) })),
    subscriberCount: row.subscriber_count,
    version: row.version,
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function listPlans(ctx: BillingCtx, query: PlanListQuery): Promise<PlanListResponse> {
  const rows = await repo.list(ctx.client, ctx.issuer, { status: query.status === 'all' ? null : query.status, audience: query.audience ?? null, publicOnly: false });
  return { items: rows.map(toPlanView) };
}

export async function getPlan(ctx: BillingCtx, id: string): Promise<PlanView> {
  const row = await repo.find(ctx.client, ctx.issuer, id);
  if (!row) throw new AppError('PLAN_NOT_FOUND');
  return toPlanView(row);
}

async function audit(ctx: BillingCtx, action: string, plan: PlanView, extra: Record<string, unknown> = {}): Promise<void> {
  await recordOnAcrossScopes(
    ctx.client,
    {
      action,
      scopeType: ctx.issuer.type,
      scopeId: ctx.issuer.id,
      entityType: 'plan',
      entityId: plan.id,
      summary: { name: plan.name, basePrice: plan.basePrice, pricePerClient: plan.pricePerClient, billingCycle: plan.billingCycle, status: plan.status, ...extra },
    },
    { ...ctx.actor, userId: ctx.actor.userId ?? undefined },
  );
}

function assertShape(ctx: BillingCtx, audience: PlanView['audience'], pricePerClient: string): void {
  if (ctx.issuer.type === 'partner' && audience === 'partner') throw new AppError('PLAN_NOT_AVAILABLE');
  if (audience === 'company' && Number(pricePerClient) !== 0) throw new AppError('PLAN_PRICE_NOT_ALLOWED', undefined, { fieldIssues: { pricePerClient: [{ code: 'NOT_ALLOWED' }] } });
}

/**
 * M43: a partner cannot sell what it has not bought. Only what this save adds is checked: when the partner later moves to a
 * smaller plan, its old plans stay editable, and the plan check still gives a client no more than its partner has.
 */
async function assertOwned(ctx: BillingCtx, next: Pick<PlanCreateRequest, 'features' | 'limits'>, before?: PlanView): Promise<void> {
  if (ctx.issuer.type !== 'partner') return;
  const own = await sellableBy(ctx.client, ctx.issuer.id);
  if (!own) return;
  const feature = next.features.find((f) => !own.features.has(f) && !before?.features.includes(f));
  if (feature) throw new AppError('PLAN_FEATURE_NOT_OWNED', { feature });
  for (const { key, value } of next.limits) {
    const max = own.limits.get(key);
    if (max !== undefined && value > max && value !== before?.limits.find((l) => l.key === key)?.value) throw new AppError('PLAN_LIMIT_NOT_OWNED', { key, max });
  }
}

export async function createPlan(ctx: BillingCtx, body: PlanCreateRequest): Promise<PlanView> {
  assertShape(ctx, body.audience, body.pricePerClient);
  await assertOwned(ctx, body);
  const id = await repo.insert(ctx.client, ctx.issuer, body, ctx.actor.userId!);
  if (!id) throw new AppError('PLAN_CODE_TAKEN', undefined, { fieldIssues: { code: [{ code: 'ALREADY_EXISTS' }] } });
  await repo.replaceEntitlements(ctx.client, id, body.features, body.limits);
  const plan = await getPlan(ctx, id);
  await audit(ctx, AUDIT_ACTIONS.PLAN_CREATED, plan);
  return plan;
}

async function lockPlan(ctx: BillingCtx, id: string, version: number): Promise<PlanView> {
  const row = await repo.find(ctx.client, ctx.issuer, id, true);
  if (!row) throw new AppError('PLAN_NOT_FOUND');
  if (row.version !== version) throw new AppError('PLAN_VERSION_CONFLICT');
  return toPlanView(row);
}

export async function updatePlan(ctx: BillingCtx, id: string, body: PlanUpdateRequest): Promise<PlanView> {
  const before = await lockPlan(ctx, id, body.version);
  if (before.status === 'archived') throw new AppError('PLAN_ARCHIVED');
  assertShape(ctx, before.audience, body.pricePerClient);
  await assertOwned(ctx, body, before);
  await repo.update(ctx.client, id, body, ctx.actor.userId!);
  await repo.replaceEntitlements(ctx.client, id, body.features, body.limits);
  const plan = await getPlan(ctx, id);
  await audit(ctx, AUDIT_ACTIONS.PLAN_UPDATED, plan, {
    previousBasePrice: before.basePrice,
    previousPricePerClient: before.pricePerClient,
    addedFeatures: plan.features.filter((f) => !before.features.includes(f)),
    removedFeatures: before.features.filter((f) => !plan.features.includes(f)),
  });
  return plan;
}

/** Publish, archive or restore. An archived plan keeps its customers and keeps renewing; nobody new can get it. */
export async function setPlanStatus(ctx: BillingCtx, id: string, body: PlanStatusRequest): Promise<PlanView> {
  const before = await lockPlan(ctx, id, body.version);
  if (before.status === body.status) return before;
  await repo.setStatus(ctx.client, id, body.status, ctx.actor.userId!);
  const plan = await getPlan(ctx, id);
  await audit(ctx, AUDIT_ACTIONS.PLAN_STATUS_CHANGED, plan, { previousStatus: before.status });
  return plan;
}
