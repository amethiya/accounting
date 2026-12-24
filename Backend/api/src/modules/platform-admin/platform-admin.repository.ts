import type { AdminAttentionKind, AdminUserKind, AdminUserState, FirmHealth, SubscriptionState, UsageArea } from '@books/shared';
import { FIRM_QUIET_DAYS } from '@books/shared';
import type { PoolClient } from 'pg';

/**
 * M46: the platform's view of its customers. Like the analytics (T-2704 D1) it reads other modules' tables directly, because
 * one page needs firms, people, plans and use together and sorted (see DECISIONS.md). It reads who and how much, and no
 * table that holds books. Every statement runs in platform scope, which the service checks first.
 */
const TODAY = "(now() AT TIME ZONE 'Asia/Kolkata')::date";
const num = (v: unknown): number => Number(v ?? 0);

/** The live subscription of a partner (`s.partner_id`) or a company (`s.company_id`) with its state worked out as billing does. */
const liveSubscription = (subject: string, issuerFilter = ''): string => `
  SELECT s.id AS subscription_id, p.id AS plan_id, p.name AS plan_name,
         billing_state(s.status, s.trial_ends_at, s.current_period_end,
           (SELECT min(i.due_on) FROM billing_invoices i WHERE i.subscription_id = s.id AND i.status = 'open' AND i.kind = 'period'),
           COALESCE((SELECT b.grace_days FROM billing_settings b WHERE b.issuer_type = s.issuer_type AND b.issuer_id IS NOT DISTINCT FROM s.issuer_id), 30)) AS state
    FROM subscriptions s JOIN plans p ON p.id = s.plan_id
   WHERE s.ended_at IS NULL AND ${subject} ${issuerFilter} LIMIT 1`;

// ---------------------------------------------------------------------- firms

export interface FirmRow {
  id: string;
  name: string;
  registration_number: string | null;
  status: 'active' | 'suspended' | 'closed';
  partner_id: string | null;
  partner_name: string | null;
  partner_status: 'active' | 'suspended' | 'closed' | null;
  owner_name: string | null;
  owner_email: string | null;
  client_count: number;
  team_count: number;
  subscription_id: string | null;
  plan_name: string | null;
  state: SubscriptionState | null;
  last_active: string | null;
  health: FirmHealth;
  created_at: Date;
}

const FIRMS = `
  SELECT f.id, f.name, f.registration_number, f.status, f.created_at, p.id AS partner_id, p.name AS partner_name, p.status AS partner_status,
         own.full_name AS owner_name, own.email AS owner_email, c.n AS client_count, t.n AS team_count,
         sub.subscription_id, sub.plan_name, sub.state, act.last_active::text AS last_active,
         CASE WHEN f.status <> 'active' OR p.status <> 'active' THEN 'suspended'
              WHEN act.last_active IS NULL THEN 'not_started'
              WHEN act.last_active < ${TODAY} - ${FIRM_QUIET_DAYS} THEN 'quiet'
              ELSE 'active' END AS health
    FROM ca_firms f
    LEFT JOIN partners p ON p.id = f.partner_id
    CROSS JOIN LATERAL (SELECT count(*)::int AS n FROM ca_firm_clients e JOIN companies x ON x.id = e.company_id AND x.status = 'active' WHERE e.ca_firm_id = f.id AND e.status = 'active') c
    CROSS JOIN LATERAL (SELECT count(DISTINCT a.user_id)::int AS n, max(u.last_login_at) AS last_login
                          FROM user_role_assignments a JOIN users u ON u.id = a.user_id WHERE a.scope_type = 'ca_firm' AND a.scope_id = f.id) t
    CROSS JOIN LATERAL (SELECT GREATEST((t.last_login AT TIME ZONE 'Asia/Kolkata')::date, (SELECT max(d.day) FROM usage_daily d WHERE d.ca_firm_id = f.id)) AS last_active) act
    LEFT JOIN LATERAL (SELECT u.full_name, u.email FROM user_role_assignments a JOIN roles r ON r.id = a.role_id AND r.slug = 'ca-owner' JOIN users u ON u.id = a.user_id
                        WHERE a.scope_type = 'ca_firm' AND a.scope_id = f.id ORDER BY a.created_at, u.id LIMIT 1) own ON true
    LEFT JOIN LATERAL (${liveSubscription('s.partner_id = f.partner_id', "AND s.subject_type = 'partner'")}) sub ON true`;

export type FirmSort = 'name' | 'clients' | 'team' | 'lastActive' | 'createdAt';
const FIRM_SORT: Record<FirmSort, string> = { name: 'lower(name)', clients: 'client_count', team: 'team_count', lastActive: 'last_active', createdAt: 'created_at' };

export async function listFirms(
  client: PoolClient,
  f: { search: string | null; searchPeople: boolean; health: FirmHealth | null; sort: FirmSort; dir: 'asc' | 'desc'; limit: number; offset: number },
): Promise<{ rows: FirmRow[]; total: number }> {
  const { rows } = await client.query<FirmRow & { total: number }>(
    `WITH firms AS (${FIRMS})
     SELECT *, count(*) OVER ()::int AS total FROM firms
      WHERE ($1::text IS NULL OR name ILIKE $1 OR partner_name ILIKE $1 OR ($2 AND (owner_name ILIKE $1 OR owner_email ILIKE $1)))
        AND ($3::text IS NULL OR health = $3)
      ORDER BY ${FIRM_SORT[f.sort]} ${f.dir} NULLS LAST, id LIMIT $4 OFFSET $5`,
    [f.search, f.searchPeople, f.health, f.limit, f.offset],
  );
  return { rows, total: rows[0]?.total ?? 0 };
}

export async function findFirm(client: PoolClient, id: string): Promise<FirmRow | null> {
  const { rows } = await client.query<FirmRow>(`${FIRMS} WHERE f.id = $1`, [id]);
  return rows[0] ?? null;
}

export async function pendingFirmInvitations(client: PoolClient, firmId: string): Promise<number> {
  const { rows } = await client.query(`SELECT count(*) AS n FROM user_invitations WHERE (ca_firm_id = $1 OR companion_ca_firm_id = $1) AND status = 'pending' AND expires_at > now()`, [firmId]);
  return num(rows[0]?.n);
}

export async function firmUsage(client: PoolClient, firmId: string, days: number): Promise<{ area: UsageArea; people: number; changes: number }[]> {
  const { rows } = await client.query<{ area: UsageArea; people: number; changes: number }>(
    `SELECT area, count(DISTINCT user_id)::int AS people, sum(changes)::int AS changes FROM usage_daily
      WHERE ca_firm_id = $1 AND day > ${TODAY} - $2::int GROUP BY area ORDER BY sum(changes) DESC, sum(opens) DESC, area`,
    [firmId, days],
  );
  return rows;
}

// ----------------------------------------------------------------- businesses

export interface BusinessRow {
  id: string;
  name: string;
  status: 'active' | 'suspended' | 'closed';
  city: string | null;
  firm_id: string | null;
  firm_name: string | null;
  user_count: number;
  subscription_id: string | null;
  plan_name: string | null;
  state: SubscriptionState | null;
  created_at: Date;
}

export async function listBusinesses(
  client: PoolClient,
  f: { search: string | null; firmId: string | null; withoutFirm: boolean; status: string | null; sort: 'name' | 'createdAt'; dir: 'asc' | 'desc'; limit: number; offset: number },
): Promise<{ rows: BusinessRow[]; total: number }> {
  const from = `FROM companies c
    LEFT JOIN LATERAL (SELECT x.id, x.name FROM ca_firm_clients e JOIN ca_firms x ON x.id = e.ca_firm_id WHERE e.company_id = c.id AND e.status = 'active'
                        ORDER BY (e.ca_firm_id = c.ca_firm_id) DESC NULLS LAST, e.assigned_at LIMIT 1) firm ON true
   WHERE ($1::text IS NULL OR c.name ILIKE $1 OR c.legal_name ILIKE $1)
     AND ($2::uuid IS NULL OR EXISTS (SELECT 1 FROM ca_firm_clients e WHERE e.company_id = c.id AND e.ca_firm_id = $2 AND e.status = 'active'))
     AND (NOT $3::boolean OR firm.id IS NULL) AND ($4::text IS NULL OR c.status::text = $4)`;
  const args = [f.search, f.firmId, f.withoutFirm, f.status];
  const total = await client.query(`SELECT count(*) AS n ${from}`, args);
  // The page is cut first: plans and people are looked up for its rows only.
  const { rows } = await client.query<BusinessRow>(
    `SELECT pg.*, sub.subscription_id, sub.plan_name, sub.state,
            (SELECT count(DISTINCT a.user_id)::int FROM user_role_assignments a WHERE a.scope_type = 'company' AND a.scope_id = pg.id) AS user_count
       FROM (SELECT c.id, c.name, c.status, c.city, c.created_at, firm.id AS firm_id, firm.name AS firm_name ${from}
              ORDER BY ${f.sort === 'name' ? 'lower(c.name)' : 'c.created_at'} ${f.dir}, c.id LIMIT $5 OFFSET $6) pg
       LEFT JOIN LATERAL (${liveSubscription('s.company_id = pg.id')}) sub ON true
      ORDER BY ${f.sort === 'name' ? 'lower(pg.name)' : 'pg.created_at'} ${f.dir}, pg.id`,
    [...args, f.limit, f.offset],
  );
  return { rows, total: num(total.rows[0]?.n) };
}

// ---------------------------------------------------------------------- users

export interface UserRow {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  kind: AdminUserKind;
  state: AdminUserState;
  mfa_enabled: boolean;
  last_login_at: Date | null;
  created_at: Date;
}

const USERS = `
  SELECT u.id, u.full_name, u.email, u.phone, u.mfa_enabled, u.last_login_at, u.created_at,
         CASE WHEN k.platform THEN 'platform' WHEN k.accountant THEN 'accountant' WHEN k.business THEN 'business' ELSE 'none' END AS kind,
         CASE WHEN u.status IN ('suspended', 'disabled') THEN 'suspended' WHEN u.status = 'invited' THEN 'invited' WHEN u.locked_until > now() THEN 'locked' ELSE 'active' END AS state
    FROM users u
    CROSS JOIN LATERAL (SELECT bool_or(a.scope_type = 'platform') AS platform, bool_or(a.scope_type IN ('partner', 'ca_firm')) AS accountant, bool_or(a.scope_type = 'company') AS business
                          FROM user_role_assignments a WHERE a.user_id = u.id) k`;

export type UserSort = 'name' | 'lastLogin' | 'createdAt';
const USER_SORT: Record<UserSort, string> = { name: 'lower(full_name)', lastLogin: 'last_login_at', createdAt: 'created_at' };

export async function listUsers(
  client: PoolClient,
  f: { search: string | null; kind: AdminUserKind | null; state: AdminUserState | null; firmId: string | null; sort: UserSort; dir: 'asc' | 'desc'; limit: number; offset: number },
): Promise<{ rows: UserRow[]; total: number }> {
  const { rows } = await client.query<UserRow & { total: number }>(
    `WITH people AS (${USERS})
     SELECT *, count(*) OVER ()::int AS total FROM people
      WHERE ($1::text IS NULL OR full_name ILIKE $1 OR email ILIKE $1 OR phone ILIKE $1) AND ($2::text IS NULL OR kind = $2) AND ($3::text IS NULL OR state = $3)
        AND ($4::uuid IS NULL OR EXISTS (SELECT 1 FROM user_role_assignments a WHERE a.user_id = people.id AND a.scope_type = 'ca_firm' AND a.scope_id = $4))
      ORDER BY ${USER_SORT[f.sort]} ${f.dir} NULLS LAST, id LIMIT $5 OFFSET $6`,
    [f.search, f.kind, f.state, f.firmId, f.limit, f.offset],
  );
  return { rows, total: rows[0]?.total ?? 0 };
}

export async function findUser(client: PoolClient, id: string): Promise<UserRow | null> {
  const { rows } = await client.query<UserRow>(`${USERS} WHERE u.id = $1`, [id]);
  return rows[0] ?? null;
}

export interface PlaceRow {
  user_id: string;
  scope_type: 'platform' | 'partner' | 'ca_firm' | 'company';
  scope_id: string | null;
  name: string | null;
  roles: string[];
  place_count: number;
}

/** Where each person works, widest first, at most `limit` places a person. */
export async function placesOf(client: PoolClient, userIds: string[], limit: number): Promise<PlaceRow[]> {
  const { rows } = await client.query<PlaceRow>(
    `SELECT * FROM (
       SELECT a.user_id, a.scope_type, a.scope_id, COALESCE(p.name, f.name, c.name) AS name, array_agg(DISTINCT r.name) AS roles,
              count(*) OVER (PARTITION BY a.user_id)::int AS place_count,
              row_number() OVER (PARTITION BY a.user_id ORDER BY a.scope_type, COALESCE(p.name, f.name, c.name), a.scope_id) AS nth
         FROM user_role_assignments a JOIN roles r ON r.id = a.role_id
         LEFT JOIN partners p ON a.scope_type = 'partner' AND p.id = a.scope_id
         LEFT JOIN ca_firms f ON a.scope_type = 'ca_firm' AND f.id = a.scope_id
         LEFT JOIN companies c ON a.scope_type = 'company' AND c.id = a.scope_id
        WHERE a.user_id = ANY($1::uuid[])
        GROUP BY a.user_id, a.scope_type, a.scope_id, p.name, f.name, c.name) x
      WHERE nth <= $2 ORDER BY user_id, nth`,
    [userIds, limit],
  );
  return rows;
}

// ----------------------------------------------------------------------- home

/** The number behind each line of "Needs your attention". */
const ATTENTION: Record<AdminAttentionKind, string> = {
  bills_overdue: `SELECT count(*) AS n FROM billing_invoices WHERE issuer_type = 'platform' AND status = 'open' AND due_on < ${TODAY}`,
  trials_ending: `SELECT count(*) AS n FROM subscriptions WHERE issuer_type = 'platform' AND ended_at IS NULL AND status = 'trialing' AND trial_ends_at BETWEEN now() AND now() + interval '7 days'`,
  trials_ended: `SELECT count(*) AS n FROM subscriptions WHERE issuer_type = 'platform' AND ended_at IS NULL AND status = 'trialing' AND trial_ends_at < now()`,
  // A firm added this week is still settling in.
  firms_not_started: `SELECT count(*) AS n FROM (${FIRMS}) x WHERE health = 'not_started' AND created_at < now() - interval '7 days'`,
  firms_quiet: `SELECT count(*) AS n FROM (${FIRMS}) x WHERE health = 'quiet'`,
  invitations_expired: `SELECT count(*) AS n FROM user_invitations WHERE scope_type IN ('partner', 'ca_firm') AND status = 'pending' AND expires_at < now()`,
  users_locked: `SELECT count(*) AS n FROM users WHERE status = 'active' AND locked_until > now()`,
  website_requests: `SELECT count(*) AS n FROM website_leads WHERE status = 'new'`,
  support_waiting: `SELECT count(*) AS n FROM support_accesses WHERE status = 'requested' AND requested_at > now() - interval '7 days'`,
};

export async function attentionCount(client: PoolClient, kind: AdminAttentionKind): Promise<number> {
  const { rows } = await client.query(ATTENTION[kind]);
  return num(rows[0]?.n);
}

/** One row per plan: what its paying customers bring in each month before tax. A yearly price counts as a twelfth. */
export async function revenueByPlan(client: PoolClient): Promise<{ plan_id: string; plan_name: string; customers: number; monthly: string }[]> {
  const { rows } = await client.query<{ plan_id: string; plan_name: string; customers: number; monthly: string }>(
    `SELECT p.id AS plan_id, p.name AS plan_name, count(*)::int AS customers,
            round(sum((p.base_price + p.price_per_client * CASE WHEN s.partner_id IS NULL THEN 0 ELSE billing_usage('partner', s.partner_id, 'limit.companies') END)
                      / CASE p.billing_cycle WHEN 'year' THEN 12 ELSE 1 END), 2)::text AS monthly
       FROM subscriptions s JOIN plans p ON p.id = s.plan_id
      WHERE s.issuer_type = 'platform' AND s.ended_at IS NULL AND s.status = 'active'
      GROUP BY p.id, p.name ORDER BY sum(p.base_price) DESC, p.name`,
  );
  return rows;
}

export async function moneyTotals(client: PoolClient): Promise<{ trials: number; overdue_amount: string; overdue_bills: number; collected: string }> {
  const { rows } = await client.query<{ trials: number; overdue_amount: string; overdue_bills: number; collected: string }>(
    `SELECT (SELECT count(*)::int FROM subscriptions WHERE issuer_type = 'platform' AND ended_at IS NULL AND status = 'trialing' AND trial_ends_at > now()) AS trials,
            COALESCE(sum(total - credit_applied) FILTER (WHERE status = 'open' AND due_on < ${TODAY}), 0)::numeric(18,2)::text AS overdue_amount,
            (count(*) FILTER (WHERE status = 'open' AND due_on < ${TODAY}))::int AS overdue_bills,
            COALESCE(sum(total - credit_applied) FILTER (WHERE status = 'paid' AND paid_on >= date_trunc('month', ${TODAY})), 0)::numeric(18,2)::text AS collected
       FROM billing_invoices WHERE issuer_type = 'platform'`,
  );
  return rows[0]!;
}

/** One row per month, empty ones included; the last is this month. */
export async function receivedByMonth(client: PoolClient, months: number): Promise<{ month: string; amount: string }[]> {
  const { rows } = await client.query<{ month: string; amount: string }>(
    `SELECT to_char(m.start, 'YYYY-MM') AS month, COALESCE(sum(i.total - i.credit_applied), 0)::numeric(18,2)::text AS amount
       FROM generate_series(date_trunc('month', ${TODAY}::timestamp) - make_interval(months => $1::int - 1), date_trunc('month', ${TODAY}::timestamp), interval '1 month') AS m(start)
       LEFT JOIN billing_invoices i ON i.issuer_type = 'platform' AND i.status = 'paid' AND i.paid_on >= m.start::date AND i.paid_on < (m.start + interval '1 month')::date
      GROUP BY m.start ORDER BY m.start`,
    [months],
  );
  return rows;
}

/** Accounting firms by what their people saved, never by person. */
export async function busiestFirms(client: PoolClient, days: number, limit: number): Promise<{ id: string; name: string; changes: number }[]> {
  const { rows } = await client.query<{ id: string; name: string; changes: number }>(
    `SELECT f.id, f.name, sum(u.changes)::int AS changes FROM usage_daily u JOIN ca_firms f ON f.id = u.ca_firm_id
      WHERE u.day > ${TODAY} - $1::int GROUP BY f.id HAVING sum(u.changes) > 0 ORDER BY 3 DESC, f.name, f.id LIMIT $2`,
    [days, limit],
  );
  return rows;
}

// ---------------------------------------------------------------------- usage

export interface AreaRow {
  area: UsageArea;
  people: number;
  previous_people: number;
  firms: number;
  changes: number;
  corrections: number;
  plan_blocks: number;
  failures: number;
  slow: number;
}

/** `$1` = length of the period in days, `$2` = accountant, business or null for both. The period before it has the same length. */
const IN_AUDIENCE = '($2::text IS NULL OR audience = $2)';
const NOW = `day > ${TODAY} - $1::int`;
const BEFORE = `day <= ${TODAY} - $1::int AND day > ${TODAY} - 2 * $1::int`;

export async function usageByArea(client: PoolClient, days: number, audience: string | null): Promise<AreaRow[]> {
  const sum = (column: string) => `COALESCE(sum(${column}) FILTER (WHERE ${NOW}), 0)::int AS ${column}`;
  const { rows } = await client.query<AreaRow>(
    `SELECT area, (count(DISTINCT user_id) FILTER (WHERE ${NOW}))::int AS people, (count(DISTINCT user_id) FILTER (WHERE ${BEFORE}))::int AS previous_people,
            (count(DISTINCT ca_firm_id) FILTER (WHERE ${NOW}))::int AS firms,
            ${['changes', 'corrections', 'plan_blocks', 'failures', 'slow'].map(sum).join(', ')}
       FROM usage_daily WHERE day > ${TODAY} - 2 * $1::int AND ${IN_AUDIENCE} GROUP BY area`,
    [days, audience],
  );
  return rows;
}

export async function usageTotals(client: PoolClient, days: number, audience: string | null) {
  const { rows } = await client.query<{ people: number; previous_people: number; firms: number; changes: number; previous_changes: number; total_firms: number; since: string | null }>(
    `SELECT (count(DISTINCT user_id) FILTER (WHERE ${NOW}))::int AS people, (count(DISTINCT user_id) FILTER (WHERE ${BEFORE}))::int AS previous_people,
            (count(DISTINCT ca_firm_id) FILTER (WHERE ${NOW}))::int AS firms,
            COALESCE(sum(changes) FILTER (WHERE ${NOW}), 0)::int AS changes, COALESCE(sum(changes) FILTER (WHERE ${BEFORE}), 0)::int AS previous_changes,
            (SELECT count(*)::int FROM ca_firms WHERE status = 'active') AS total_firms, (SELECT min(day)::text FROM usage_daily) AS since
       FROM usage_daily WHERE day > ${TODAY} - 2 * $1::int AND ${IN_AUDIENCE}`,
    [days, audience],
  );
  return rows[0]!;
}

/** One row per bucket of `step` days, empty ones included; the last bucket ends today. */
export async function usageTrend(client: PoolClient, days: number, step: number, audience: string | null): Promise<{ from: string; people: number; changes: number }[]> {
  const { rows } = await client.query<{ from: string; people: number; changes: number }>(
    `SELECT b.start::date::text AS "from", count(DISTINCT u.user_id)::int AS people, COALESCE(sum(u.changes), 0)::int AS changes
       FROM generate_series(${TODAY} - $1::int + 1, ${TODAY}, make_interval(days => $3::int)) AS b(start)
       LEFT JOIN usage_daily u ON u.day >= b.start::date AND u.day < b.start::date + $3::int AND ${IN_AUDIENCE}
      GROUP BY b.start ORDER BY b.start`,
    [days, audience, step],
  );
  return rows;
}
