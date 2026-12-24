import type { ReferralStatus } from '@books/shared';
import type { PoolClient } from 'pg';

import type { Subject } from './billing.types.js';

/** Refer and earn (migration 0102): SQL for codes, referrals and money off. Platform scope only, by the row policies. */

const ownerColumn = (s: Subject): 'partner_id' | 'company_id' => (s.type === 'partner' ? 'partner_id' : 'company_id');

export interface ReferralSettingsRow {
  enabled: boolean;
  referrer_reward: string;
  friend_reward: string;
  version: number;
}

export async function getSettings(client: PoolClient, lock = false): Promise<ReferralSettingsRow> {
  const { rows } = await client.query<ReferralSettingsRow>(`SELECT enabled, referrer_reward::text, friend_reward::text, version FROM referral_settings${lock ? ' FOR UPDATE' : ''}`);
  if (!rows[0]) throw new Error('referral settings are not visible to this session.');
  return rows[0];
}

export async function updateSettings(client: PoolClient, s: { enabled: boolean; referrerReward: string; friendReward: string }, userId: string | null): Promise<void> {
  await client.query('UPDATE referral_settings SET enabled = $1, referrer_reward = $2, friend_reward = $3, updated_by = $4, updated_at = now(), version = version + 1', [
    s.enabled,
    s.referrerReward,
    s.friendReward,
    userId,
  ]);
}

// ------------------------------------------------------------------------ codes

export async function findCode(client: PoolClient, owner: Subject): Promise<string | null> {
  const { rows } = await client.query<{ code: string }>(`SELECT code FROM referral_codes WHERE ${ownerColumn(owner)} = $1`, [owner.id]);
  return rows[0]?.code ?? null;
}

/** Nothing happens when the code is taken or the customer got one meanwhile: the caller reads again. */
export async function insertCode(client: PoolClient, owner: Subject, code: string): Promise<void> {
  await client.query(`INSERT INTO referral_codes (code, ${ownerColumn(owner)}) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [code, owner.id]);
}

export async function ownerOfCode(client: PoolClient, code: string): Promise<Subject | null> {
  const { rows } = await client.query<Subject>("SELECT CASE WHEN partner_id IS NULL THEN 'company' ELSE 'partner' END AS type, COALESCE(partner_id, company_id) AS id FROM referral_codes WHERE code = $1", [code]);
  return rows[0] ?? null;
}

// -------------------------------------------------------------------- referrals

/** The two are one customer, or run by the same people: a client company of the partner, or anybody who can sign in to both. */
export async function areConnected(client: PoolClient, a: Subject, b: Subject): Promise<boolean> {
  const { rows } = await client.query<{ yes: boolean }>(
    `WITH people AS (
       SELECT x.id AS subject_id, r.user_id
         FROM (VALUES ($1::text, $2::uuid), ($3::text, $4::uuid)) AS x(type, id)
         JOIN user_role_assignments r ON (r.scope_type::text = x.type AND r.scope_id = x.id)
              OR (x.type = 'partner' AND r.scope_type = 'ca_firm' AND EXISTS (SELECT 1 FROM ca_firms f WHERE f.id = r.scope_id AND f.partner_id = x.id))
     )
     SELECT $2::uuid = $4::uuid
         OR EXISTS (SELECT 1 FROM companies c WHERE (c.id, c.partner_id) IN (($2::uuid, $4::uuid), ($4::uuid, $2::uuid)))
         OR EXISTS (SELECT 1 FROM people p JOIN people q ON q.user_id = p.user_id WHERE p.subject_id = $2::uuid AND q.subject_id = $4::uuid)
         OR EXISTS (SELECT 1 FROM referrals r JOIN referral_codes k ON k.code = r.code
                     WHERE COALESCE(r.friend_partner_id, r.friend_company_id) = $4::uuid AND COALESCE(k.partner_id, k.company_id) = $2::uuid) AS yes`,
    [a.type, a.id, b.type, b.id],
  );
  return rows[0]?.yes === true;
}

/** Has ever paid the platform. */
export async function hasPaid(client: PoolClient, subject: Subject): Promise<boolean> {
  const { rows } = await client.query<{ yes: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM billing_invoices i JOIN subscriptions s ON s.id = i.subscription_id WHERE i.issuer_type = 'platform' AND i.status = 'paid' AND s.${ownerColumn(subject)} = $1) AS yes`,
    [subject.id],
  );
  return rows[0]?.yes === true;
}

export async function wasReferred(client: PoolClient, friend: Subject): Promise<boolean> {
  const { rows } = await client.query<{ yes: boolean }>('SELECT EXISTS (SELECT 1 FROM referrals WHERE COALESCE(friend_partner_id, friend_company_id) = $1) AS yes', [friend.id]);
  return rows[0]?.yes === true;
}

/** Null when this customer was brought in already. */
export async function insertReferral(client: PoolClient, r: { code: string; friend: Subject; referrerReward: string; friendReward: string; userId: string | null }): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO referrals (code, friend_${ownerColumn(r.friend)}, referrer_reward, friend_reward, created_by) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING id`,
    [r.code, r.friend.id, r.referrerReward, r.friendReward, r.userId],
  );
  return rows[0]?.id ?? null;
}

/** Only the first call for a referral that still waits returns a row. */
export async function markEarned(client: PoolClient, friend: Subject, billId: string): Promise<{ id: string; code: string; referrer_reward: string } | null> {
  const { rows } = await client.query<{ id: string; code: string; referrer_reward: string }>(
    `UPDATE referrals SET status = 'earned', earned_at = now(), earned_bill_id = $2, updated_at = now()
      WHERE COALESCE(friend_partner_id, friend_company_id) = $1 AND status = 'joined' RETURNING id, code, referrer_reward::text`,
    [friend.id, billId],
  );
  return rows[0] ?? null;
}

export async function decline(client: PoolClient, id: string, reason: string, userId: string | null): Promise<boolean> {
  const { rowCount } = await client.query("UPDATE referrals SET status = 'declined', decline_reason = $2, updated_by = $3, updated_at = now() WHERE id = $1 AND status = 'joined'", [id, reason, userId]);
  return (rowCount ?? 0) > 0;
}

export interface ReferralRow {
  id: string;
  code: string;
  referrer_type: Subject['type'];
  referrer_id: string;
  referrer_name: string;
  friend_type: Subject['type'];
  friend_id: string;
  friend_name: string;
  status: ReferralStatus;
  referrer_reward: string;
  friend_reward: string;
  joined_on: string;
  earned_on: string | null;
  decline_reason: string | null;
}

const FROM = `
    FROM referrals r
    JOIN referral_codes k ON k.code = r.code
    LEFT JOIN partners kp ON kp.id = k.partner_id
    LEFT JOIN companies kc ON kc.id = k.company_id
    LEFT JOIN partners fp ON fp.id = r.friend_partner_id
    LEFT JOIN companies fc ON fc.id = r.friend_company_id`;
const SELECT = `
  SELECT r.id, r.code, CASE WHEN k.partner_id IS NULL THEN 'company' ELSE 'partner' END AS referrer_type, COALESCE(k.partner_id, k.company_id) AS referrer_id, COALESCE(kp.name, kc.name) AS referrer_name,
         CASE WHEN r.friend_partner_id IS NULL THEN 'company' ELSE 'partner' END AS friend_type, COALESCE(r.friend_partner_id, r.friend_company_id) AS friend_id, COALESCE(fp.name, fc.name) AS friend_name,
         r.status, r.referrer_reward::text, r.friend_reward::text, (r.joined_at AT TIME ZONE 'Asia/Kolkata')::date::text AS joined_on,
         (r.earned_at AT TIME ZONE 'Asia/Kolkata')::date::text AS earned_on, r.decline_reason ${FROM}`;

export async function find(client: PoolClient, id: string): Promise<ReferralRow | null> {
  const { rows } = await client.query<ReferralRow>(`${SELECT} WHERE r.id = $1`, [id]);
  return rows[0] ?? null;
}

export async function listByReferrer(client: PoolClient, referrer: Subject): Promise<ReferralRow[]> {
  const { rows } = await client.query<ReferralRow>(`${SELECT} WHERE k.${ownerColumn(referrer)} = $1 ORDER BY r.joined_at DESC, r.id LIMIT 100`, [referrer.id]);
  return rows;
}

export async function list(client: PoolClient, f: { status: ReferralStatus | null; search: string | null; page: number; pageSize: number }): Promise<{ rows: ReferralRow[]; total: number }> {
  const where = `WHERE ($1::text IS NULL OR r.status = $1) AND ($2::text IS NULL OR r.code ILIKE $2 OR COALESCE(kp.name, kc.name) ILIKE $2 OR COALESCE(fp.name, fc.name) ILIKE $2)`;
  const count = await client.query<{ n: number }>(`SELECT count(*)::int AS n ${FROM} ${where}`, [f.status, f.search]);
  const { rows } = await client.query<ReferralRow>(`${SELECT} ${where} ORDER BY r.joined_at DESC, r.id LIMIT $3 OFFSET $4`, [f.status, f.search, f.pageSize, (f.page - 1) * f.pageSize]);
  return { rows, total: count.rows[0]?.n ?? 0 };
}

// -------------------------------------------------------------------- money off

export type CreditKind = 'referrer_reward' | 'friend_reward' | 'used_on_bill' | 'bill_cancelled';

export async function insertCredit(client: PoolClient, c: { owner: Subject; kind: CreditKind; amount: string; referralId?: string; billId?: string }): Promise<void> {
  await client.query(`INSERT INTO referral_credits (${ownerColumn(c.owner)}, kind, amount, referral_id, billing_invoice_id) VALUES ($1, $2, $3, $4, $5)`, [
    c.owner.id,
    c.kind,
    c.amount,
    c.referralId ?? null,
    c.billId ?? null,
  ]);
}

const TOTALS = `COALESCE(sum(amount), 0)::numeric(18,2)::text AS balance,
  COALESCE(sum(amount) FILTER (WHERE kind IN ('referrer_reward', 'friend_reward')), 0)::numeric(18,2)::text AS given,
  COALESCE(-sum(amount) FILTER (WHERE kind IN ('used_on_bill', 'bill_cancelled')), 0)::numeric(18,2)::text AS used`;
export interface CreditTotals {
  balance: string;
  given: string;
  used: string;
}

export async function creditOf(client: PoolClient, owner: Subject): Promise<CreditTotals> {
  const { rows } = await client.query<CreditTotals>(`SELECT ${TOTALS} FROM referral_credits WHERE COALESCE(partner_id, company_id) = $1`, [owner.id]);
  return rows[0]!;
}

export async function programmeTotals(client: PoolClient): Promise<CreditTotals & { joined: number; earned: number }> {
  const { rows } = await client.query<CreditTotals & { joined: number; earned: number }>(
    `SELECT ${TOTALS}, (SELECT count(*)::int FROM referrals WHERE status = 'joined') AS joined, (SELECT count(*)::int FROM referrals WHERE status = 'earned') AS earned FROM referral_credits`,
  );
  return rows[0]!;
}
