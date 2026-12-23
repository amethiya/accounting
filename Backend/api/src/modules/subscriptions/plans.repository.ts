import type { PlanAudience, PlanLimitValue, PlanStatus } from '@books/shared';
import type { PoolClient } from 'pg';

import type { Issuer } from './billing.types.js';

/** T-2201: SQL for `plans` and `plan_entitlements`. Every read names the seller, on top of the row policies. */
export interface PlanRow {
  id: string;
  owner_type: 'platform' | 'partner';
  owner_id: string | null;
  code: string;
  name: string;
  description: string | null;
  audience: PlanAudience;
  billing_cycle: 'month' | 'year';
  base_price: string;
  price_per_client: string;
  currency: string;
  trial_days: number;
  is_public: boolean;
  sort_order: number;
  status: PlanStatus;
  version: number;
  updated_at: Date;
  features: string[];
  limits: Record<string, number>;
  subscriber_count: number;
}

const SELECT = `
  SELECT p.id, p.owner_type, p.owner_id, p.code, p.name, p.description, p.audience, p.billing_cycle, p.base_price::text, p.price_per_client::text,
         p.currency, p.trial_days, p.is_public, p.sort_order, p.status, p.version, p.updated_at,
         COALESCE((SELECT array_agg(e.key ORDER BY e.key) FROM plan_entitlements e WHERE e.plan_id = p.id AND e.kind = 'feature' AND e.enabled), '{}') AS features,
         COALESCE((SELECT jsonb_object_agg(e.key, e.limit_value) FROM plan_entitlements e WHERE e.plan_id = p.id AND e.kind = 'limit'), '{}'::jsonb) AS limits,
         (SELECT count(*)::int FROM subscriptions s WHERE s.plan_id = p.id AND s.ended_at IS NULL) AS subscriber_count
    FROM plans p
   WHERE p.owner_type = $1 AND p.owner_id IS NOT DISTINCT FROM $2::uuid`;

export async function list(client: PoolClient, owner: Issuer, filter: { status: PlanStatus | null; audience: PlanAudience | null; publicOnly: boolean }): Promise<PlanRow[]> {
  const { rows } = await client.query<PlanRow>(
    `${SELECT} AND ($3::text IS NULL OR p.status = $3) AND ($4::text IS NULL OR p.audience = $4) AND (NOT $5 OR p.is_public)
      ORDER BY p.sort_order, p.name, p.id`,
    [owner.type, owner.id, filter.status, filter.audience, filter.publicOnly],
  );
  return rows;
}

export async function find(client: PoolClient, owner: Issuer, id: string, lock = false): Promise<PlanRow | null> {
  const { rows } = await client.query<PlanRow>(`${SELECT} AND p.id = $3${lock ? ' FOR UPDATE OF p' : ''}`, [owner.type, owner.id, id]);
  return rows[0] ?? null;
}

export interface PlanWrite {
  name: string;
  description: string | null;
  billingCycle: string;
  basePrice: string;
  pricePerClient: string;
  trialDays: number;
  isPublic: boolean;
  sortOrder: number;
}

/** Null when the code is taken. */
export async function insert(client: PoolClient, owner: Issuer, p: PlanWrite & { code: string; audience: PlanAudience }, userId: string): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO plans (owner_type, owner_id, code, audience, name, description, billing_cycle, base_price, price_per_client, trial_days, is_public, sort_order, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $13)
     ON CONFLICT DO NOTHING RETURNING id`,
    [owner.type, owner.id, p.code, p.audience, p.name, p.description, p.billingCycle, p.basePrice, p.pricePerClient, p.trialDays, p.isPublic, p.sortOrder, userId],
  );
  return rows[0]?.id ?? null;
}

export async function update(client: PoolClient, id: string, p: PlanWrite, userId: string): Promise<void> {
  await client.query(
    `UPDATE plans SET name = $2, description = $3, billing_cycle = $4, base_price = $5, price_per_client = $6, trial_days = $7, is_public = $8,
            sort_order = $9, updated_by = $10, updated_at = now(), version = version + 1 WHERE id = $1`,
    [id, p.name, p.description, p.billingCycle, p.basePrice, p.pricePerClient, p.trialDays, p.isPublic, p.sortOrder, userId],
  );
}

export async function setStatus(client: PoolClient, id: string, status: PlanStatus, userId: string): Promise<void> {
  await client.query('UPDATE plans SET status = $2, updated_by = $3, updated_at = now(), version = version + 1 WHERE id = $1', [id, status, userId]);
}

/** The list is replaced as a whole. These rows are the plan's definition, not history: bills copy what they need. */
export async function replaceEntitlements(client: PoolClient, planId: string, features: string[], limits: PlanLimitValue[]): Promise<void> {
  await client.query('DELETE FROM plan_entitlements WHERE plan_id = $1', [planId]);
  await client.query("INSERT INTO plan_entitlements (plan_id, key, kind) SELECT $1, k, 'feature' FROM unnest($2::text[]) AS k", [planId, features]);
  await client.query("INSERT INTO plan_entitlements (plan_id, key, kind, limit_value) SELECT $1, k, 'limit', v FROM unnest($2::text[], $3::numeric[]) AS x(k, v)", [
    planId,
    limits.map((l) => l.key),
    limits.map((l) => l.value),
  ]);
}
