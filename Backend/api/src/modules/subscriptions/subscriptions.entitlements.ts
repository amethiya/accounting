import { PLAN_FEATURE_KEYS, PLAN_LIMIT_WARNING_RATIO, PLAN_LIMITS, planFeatureForModule, type EntitlementsView, type PlanLimitKey, type SubscriptionState, type UsageMeter } from '@books/shared';
import type { PoolClient } from 'pg';

import { asPlatform } from './subscriptions.scope.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';

/**
 * T-2202 (M26): what the plan allows. The ONLY place that answers it; the entitlement plugin and the services that hit a
 * limit all call here. No other module reads the billing tables. This file imports no other module, so any may use it.
 *
 * Rules:
 * - No subscription = no restriction (Q-PLAN-12 A). Existing customers keep working until they are given a plan.
 * - A company bought its plan from its partner: it gets that plan's features, but never one the partner itself lacks.
 *   A company that bought from the platform directly: its own plan decides. No plan of its own: its partner's plan decides.
 * - A partner that stops paying loses changes for its own firm's staff; its clients' own users carry on (Q-PLAN-13 A).
 */
interface Cover {
  subscriptionId: string;
  subjectType: 'partner' | 'company';
  subjectId: string;
  issuerType: 'platform' | 'partner';
  planName: string;
  state: SubscriptionState;
  trialEndsAt: Date | null;
  periodEnd: string | null;
  oldestDue: string | null;
  graceDays: number;
  features: ReadonlySet<string>;
  limits: ReadonlyMap<string, number>;
}

const READ_ONLY_STATES: ReadonlySet<SubscriptionState> = new Set(['trial_ended', 'suspended', 'ended']);

export function isReadOnlyState(state: SubscriptionState): boolean {
  return READ_ONLY_STATES.has(state);
}

export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The first day changes stop if nobody pays; null when no such day is known yet. */
export function readOnlyFrom(c: { state: SubscriptionState; trialEndsAt: Date | null; periodEnd: string | null; oldestDue: string | null; graceDays: number }): string | null {
  switch (c.state) {
    case 'trialing':
    case 'trial_ended':
      return c.trialEndsAt ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(c.trialEndsAt) : null;
    case 'past_due':
    case 'suspended':
      return c.oldestDue ? addDays(c.oldestDue, c.graceDays + 1) : null;
    case 'cancelled':
    case 'ended':
      if (c.periodEnd) return addDays(c.periodEnd, 1);
      return c.trialEndsAt ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(c.trialEndsAt) : null;
    case 'active':
      return null;
  }
}

interface CoverTarget {
  companyId?: string | null;
  caFirmId?: string | null;
  partnerId?: string | null;
}

interface CoverPair {
  own: Cover | null;
  partner: Cover | null;
}

async function loadCover(client: PoolClient, target: CoverTarget): Promise<CoverPair> {
  const { rows } = await client.query<{
    subscription_id: string;
    subject_type: 'partner' | 'company';
    subject_id: string;
    issuer_type: 'platform' | 'partner';
    plan_name: string;
    state: SubscriptionState;
    trial_ends_at: Date | null;
    period_end: string | null;
    oldest_due: string | null;
    grace_days: number;
    features: string[];
    limits: Record<string, number>;
  }>(
    `SELECT subscription_id, subject_type, subject_id, issuer_type, plan_name, state, trial_ends_at,
            current_period_end::text AS period_end, oldest_due::text AS oldest_due, grace_days, features, limits
       FROM billing_cover($1::uuid, $2::uuid, $3::uuid)`,
    [target.companyId ?? null, target.caFirmId ?? null, target.partnerId ?? null],
  );
  const covers = rows.map(
    (r): Cover => ({
      subscriptionId: r.subscription_id,
      subjectType: r.subject_type,
      subjectId: r.subject_id,
      issuerType: r.issuer_type,
      planName: r.plan_name,
      state: r.state,
      trialEndsAt: r.trial_ends_at,
      periodEnd: r.period_end,
      oldestDue: r.oldest_due,
      graceDays: r.grace_days,
      features: new Set(r.features),
      limits: new Map(Object.entries(r.limits).map(([k, v]) => [k, Number(v)])),
    }),
  );
  return { own: covers.find((c) => c.subjectType === 'company') ?? null, partner: covers.find((c) => c.subjectType === 'partner') ?? null };
}

/** The plans whose features and limits all have to allow an action. Empty = no plan applies. */
function applicable({ own, partner }: CoverPair): Cover[] {
  if (!own) return partner ? [partner] : [];
  return own.issuerType === 'partner' && partner ? [own, partner] : [own];
}

function hasFeature(pair: CoverPair, key: string): boolean {
  return applicable(pair).every((c) => c.features.has(key));
}

/** The first subscription that stops this caller from changing anything, or null. */
function blockingCover(pair: CoverPair, throughPractice: boolean): Cover | null {
  if (pair.own && isReadOnlyState(pair.own.state)) return pair.own;
  if (throughPractice && pair.partner && isReadOnlyState(pair.partner.state)) return pair.partner;
  return null;
}

function targetOf(tenancy: TenancyContext): CoverTarget | null {
  if (tenancy.companyId) return { companyId: tenancy.companyId };
  if (tenancy.scopeType === 'ca_firm' && tenancy.caFirmId) return { caFirmId: tenancy.caFirmId };
  if (tenancy.scopeType === 'partner' && tenancy.partnerId) return { partnerId: tenancy.partnerId };
  return null;
}

/** The firm's or partner's own people, as opposed to the client company's own users. */
function throughPractice(tenancy: TenancyContext): boolean {
  const type = tenancy.via?.scopeType ?? tenancy.scopeType;
  return type === 'ca_firm' || type === 'partner';
}

// ------------------------------------------------------------ route check

export interface RouteNeed {
  /** The plan feature the route belongs to, if any, and whether merely reading needs it. */
  feature: { key: string; blocksReading: boolean } | null;
  /** The route changes data. */
  writes: boolean;
  /** Writes on this route stop when the subscription is read-only. */
  stopsWhenReadOnly: boolean;
}

/** For the entitlement plugin. Platform staff are never limited by a customer's plan. */
export async function assertRouteAllowed(client: PoolClient, tenancy: TenancyContext, need: RouteNeed): Promise<void> {
  const target = targetOf(tenancy);
  if (!target) return;
  const checksFeature = need.feature !== null && (need.writes || need.feature.blocksReading);
  const checksReadOnly = need.writes && need.stopsWhenReadOnly;
  if (!checksFeature && !checksReadOnly) return;

  const pair = await loadCover(client, target);
  if (checksReadOnly) {
    const blocked = blockingCover(pair, throughPractice(tenancy));
    if (blocked) throw new AppError('SUBSCRIPTION_READ_ONLY', { state: blocked.state });
  }
  if (checksFeature && need.feature && !hasFeature(pair, need.feature.key)) {
    throw new AppError('PLAN_FEATURE_NOT_INCLUDED', { feature: need.feature.key });
  }
}

/**
 * The posting path (`accountingService`) calls this, so it also covers approvals, bulk posting and background jobs.
 * A plan without `feature.posting` lets people prepare work but not put it in the books (Q-PLAN-10 A).
 */
export async function assertPostingAllowed(client: PoolClient, companyId: string): Promise<void> {
  const pair = await loadCover(client, { companyId });
  const blocked = blockingCover(pair, false);
  if (blocked) throw new AppError('SUBSCRIPTION_READ_ONLY', { state: blocked.state });
  if (!hasFeature(pair, 'feature.posting')) throw new AppError('PLAN_FEATURE_NOT_INCLUDED', { feature: 'feature.posting' });
}

/**
 * For changes to a document that do not arrive on a route of its own module: review decisions, and drafts made by a
 * background job. Same rules as the route check; `via` is the assignment that admitted the person acting.
 */
export async function assertDocumentChangeAllowed(client: PoolClient, companyId: string, via: { scopeType: string }, module: string): Promise<void> {
  const pair = await loadCover(client, { companyId });
  const blocked = blockingCover(pair, via.scopeType === 'ca_firm' || via.scopeType === 'partner');
  if (blocked) throw new AppError('SUBSCRIPTION_READ_ONLY', { state: blocked.state });
  const feature = planFeatureForModule(module);
  if (feature && !hasFeature(pair, feature.key)) throw new AppError('PLAN_FEATURE_NOT_INCLUDED', { feature: feature.key });
}

/** True when the plan of this company includes the feature. For code that adapts instead of refusing. */
export async function companyHasFeature(client: PoolClient, companyId: string, key: string): Promise<boolean> {
  return hasFeature(await loadCover(client, { companyId }), key);
}

// ----------------------------------------------------------------- limits

function limitError(key: PlanLimitKey, max: number): AppError {
  switch (key) {
    case 'limit.companies':
      return new AppError('PLAN_LIMIT_COMPANIES', { max });
    case 'limit.practice_seats':
      return new AppError('PLAN_LIMIT_PRACTICE_SEATS', { max });
    case 'limit.users':
      return new AppError('PLAN_LIMIT_USERS', { max });
    case 'limit.invoices_per_month':
      return new AppError('PLAN_LIMIT_INVOICES', { max });
    case 'limit.statement_pages_per_month':
      return new AppError('PLAN_LIMIT_STATEMENT_PAGES', { max });
  }
}

async function usageOf(client: PoolClient, type: 'partner' | 'company', id: string, key: PlanLimitKey): Promise<number> {
  const { rows } = await client.query<{ used: string }>('SELECT billing_usage($1, $2::uuid, $3) AS used', [type, id, key]);
  return Number(rows[0]?.used ?? 0);
}

/** Refuses when `limit.x` is used up. The lock makes two simultaneous additions take turns, so neither slips past the limit. */
async function assertRoom(client: PoolClient, cover: Cover, countedOn: { type: 'partner' | 'company'; id: string }, key: PlanLimitKey): Promise<void> {
  const max = cover.limits.get(key);
  if (max === undefined) return;
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`plan-limit:${key}:${countedOn.id}`]);
  if ((await usageOf(client, countedOn.type, countedOn.id, key)) >= max) throw limitError(key, max);
}

/** M43: what a partner may sell on, or null when it has no plan of its own and so no restriction (Q-PLAN-12 A). */
export async function sellableBy(client: PoolClient, partnerId: string): Promise<{ features: ReadonlySet<string>; limits: ReadonlyMap<string, number> } | null> {
  return (await loadCover(client, { partnerId })).partner;
}

/** Before a client company is added to a partner, or made active again. */
export async function assertCanAddCompany(client: PoolClient, partnerId: string | null): Promise<void> {
  if (!partnerId) return;
  const { partner } = await loadCover(client, { partnerId });
  if (!partner) return;
  if (isReadOnlyState(partner.state)) throw new AppError('SUBSCRIPTION_READ_ONLY', { state: partner.state });
  await assertRoom(client, partner, { type: 'partner', id: partner.subjectId }, 'limit.companies');
}

/** Before a client company is made active again. A company that is active already takes no new place. */
export async function assertCanReactivateCompany(client: PoolClient, companyId: string, onlyOfPartner?: string): Promise<void> {
  const company = await asPlatform(client, async () => {
    const { rows } = await client.query<{ partner_id: string | null; status: string }>('SELECT partner_id, status FROM companies WHERE id = $1', [companyId]);
    return rows[0];
  });
  if (onlyOfPartner !== undefined && company?.partner_id !== onlyOfPartner) return;
  if (company && company.status !== 'active') await assertCanAddCompany(client, company.partner_id);
}

/** Before someone is invited to, or brought back into, a team. Only company and CA firm seats are counted: a partner's own office staff and platform staff are not. */
export async function assertCanAddUser(client: PoolClient, scope: { kind: 'company' | 'ca_firm' | 'partner' | 'platform'; id: string }): Promise<void> {
  if (scope.kind !== 'company' && scope.kind !== 'ca_firm') return;
  const pair = await loadCover(client, scope.kind === 'company' ? { companyId: scope.id } : { caFirmId: scope.id });
  const blocked = blockingCover(pair, scope.kind === 'ca_firm');
  if (blocked) throw new AppError('SUBSCRIPTION_READ_ONLY', { state: blocked.state });
  if (scope.kind === 'ca_firm') {
    if (pair.partner) await assertRoom(client, pair.partner, { type: 'partner', id: pair.partner.subjectId }, 'limit.practice_seats');
    return;
  }
  for (const cover of applicable(pair)) await assertRoom(client, cover, { type: 'company', id: scope.id }, 'limit.users');
}

/** Adds to this month's counters in the caller's transaction. With `enforce`, going over a limit throws and the caller rolls back. */
async function consume(client: PoolClient, companyId: string, key: PlanLimitKey, quantity: number, enforce: boolean): Promise<void> {
  if (quantity <= 0) return;
  const pair = await loadCover(client, { companyId });
  // Always the company first, then the partner: one lock order, so two postings cannot deadlock.
  for (const cover of applicable(pair)) {
    const { rows } = await client.query<{ used: string }>('SELECT billing_consume($1, $2::uuid, $3, $4::int) AS used', [cover.subjectType, cover.subjectId, key, quantity]);
    const max = cover.limits.get(key);
    if (enforce && max !== undefined && Number(rows[0]?.used ?? 0) > max) throw limitError(key, max);
  }
}

/** One sales invoice was posted. */
export async function countPostedInvoice(client: PoolClient, companyId: string): Promise<void> {
  await consume(client, companyId, 'limit.invoices_per_month', 1, true);
}

/** Before a statement is accepted. Its page count is only known after reading it, so the last upload may run over. */
export async function assertStatementPagesLeft(client: PoolClient, companyId: string): Promise<void> {
  const pair = await loadCover(client, { companyId });
  for (const cover of applicable(pair)) await assertRoom(client, cover, { type: cover.subjectType, id: cover.subjectId }, 'limit.statement_pages_per_month');
}

/** A statement was read. Never refuses: the work is done and must not be lost. */
export async function countStatementPages(client: PoolClient, companyId: string, pages: number): Promise<void> {
  await consume(client, companyId, 'limit.statement_pages_per_month', pages, false);
}

export function meterLevel(used: number, limit: number | null): UsageMeter['level'] {
  if (limit === null) return 'ok';
  if (used >= limit) return 'reached';
  return used >= limit * PLAN_LIMIT_WARNING_RATIO ? 'warning' : 'ok';
}

/** Every meter that means something for this kind of customer, limited or not. */
export async function usageMeters(client: PoolClient, type: 'partner' | 'company', id: string, limits: ReadonlyMap<string, number>): Promise<UsageMeter[]> {
  const meters: UsageMeter[] = [];
  for (const def of PLAN_LIMITS) {
    if (!(def.audience as readonly string[]).includes(type)) continue;
    // On a partner's plan this limit is per client, so there is no single number to show.
    if (type === 'partner' && def.key === 'limit.users') continue;
    const limit = limits.get(def.key) ?? null;
    const used = await usageOf(client, type, id, def.key);
    meters.push({ key: def.key, used, limit, level: meterLevel(used, limit) });
  }
  return meters;
}

// ------------------------------------------------------- GET /me/entitlements

const OPEN: EntitlementsView = { hasPlan: false, planName: null, state: null, readOnly: false, trialEndsAt: null, readOnlyFrom: null, lockedFeatures: [], usage: [], managedBy: null };

export async function getEntitlements(client: PoolClient, tenancy: TenancyContext): Promise<EntitlementsView> {
  const target = targetOf(tenancy);
  if (!target) return OPEN;
  const pair = await loadCover(client, target);
  const covers = applicable(pair);
  if (covers.length === 0) return OPEN;
  const practice = throughPractice(tenancy);
  const blocked = blockingCover(pair, practice);
  const locked = PLAN_FEATURE_KEYS.filter((key) => !hasFeature(pair, key));

  // A client covered only by its partner's plan sees what is locked, but not the partner's plan name, dates or usage.
  const main = blocked ?? pair.own ?? (practice ? pair.partner : null);
  if (!main) return { ...OPEN, hasPlan: true, lockedFeatures: locked, managedBy: 'partner' };
  return {
    hasPlan: true,
    planName: main.planName,
    state: main.state,
    readOnly: blocked !== null,
    trialEndsAt: main.trialEndsAt && main.state === 'trialing' ? main.trialEndsAt.toISOString() : null,
    readOnlyFrom: readOnlyFrom(main),
    lockedFeatures: locked,
    usage: await usageMeters(client, main.subjectType, main.subjectId, main.limits),
    managedBy: main.subjectType === 'company' && main.issuerType === 'partner' ? 'partner' : tenancy.companyId && main.subjectType === 'partner' ? 'partner' : 'self',
  };
}
