import type { PoolClient } from 'pg';

import type { Issuer, Subject } from './billing.types.js';

/** T-2203: SQL for subscriptions, bills, billing settings and payment attempts. Every read names the seller or the buyer, on top of the row policies. */

export async function today(client: PoolClient): Promise<string> {
  const { rows } = await client.query<{ d: string }>("SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text AS d");
  return rows[0]!.d;
}

// ---------------------------------------------------------------- subscriptions

export interface SubscriptionRow {
  id: string;
  issuer_type: 'platform' | 'partner';
  issuer_id: string | null;
  subject_type: 'partner' | 'company';
  subject_id: string;
  subject_name: string;
  plan_id: string;
  plan_name: string;
  billing_cycle: 'month' | 'year';
  next_plan_id: string | null;
  next_plan_name: string | null;
  status: 'trialing' | 'active' | 'cancelled';
  state: 'trialing' | 'trial_ended' | 'active' | 'past_due' | 'suspended' | 'cancelled' | 'ended';
  trial_ends_at: Date | null;
  anchor_date: string | null;
  period_index: number;
  current_period_start: string | null;
  current_period_end: string | null;
  oldest_due: string | null;
  amount_due: string;
  grace_days: number;
  ended_at: Date | null;
  version: number;
  created_at: Date;
}

const SUB_FROM = `
    FROM subscriptions s
    JOIN plans p ON p.id = s.plan_id
    LEFT JOIN plans np ON np.id = s.next_plan_id
    LEFT JOIN partners pt ON pt.id = s.partner_id
    LEFT JOIN companies co ON co.id = s.company_id
    CROSS JOIN LATERAL (
      SELECT min(i.due_on) FILTER (WHERE i.kind = 'period') AS oldest_due, COALESCE(sum(i.total - i.credit_applied), 0)::numeric(18,2) AS amount_due
        FROM billing_invoices i WHERE i.subscription_id = s.id AND i.status = 'open') d
    CROSS JOIN LATERAL (
      SELECT COALESCE((SELECT b.grace_days FROM billing_settings b WHERE b.issuer_type = s.issuer_type AND b.issuer_id IS NOT DISTINCT FROM s.issuer_id), 30) AS grace_days) g
    CROSS JOIN LATERAL (SELECT billing_state(s.status, s.trial_ends_at, s.current_period_end, d.oldest_due, g.grace_days) AS state) st`;

const SUB_SELECT = `
  SELECT s.id, s.issuer_type, s.issuer_id, s.subject_type, COALESCE(s.partner_id, s.company_id) AS subject_id, COALESCE(pt.name, co.name, '') AS subject_name,
         s.plan_id, p.name AS plan_name, p.billing_cycle, s.next_plan_id, np.name AS next_plan_name, s.status, st.state, s.trial_ends_at,
         s.anchor_date::text, s.period_index, s.current_period_start::text, s.current_period_end::text, d.oldest_due::text, d.amount_due::text,
         g.grace_days, s.ended_at, s.version, s.created_at ${SUB_FROM}`;

const ISSUER = 's.issuer_type = $1 AND s.issuer_id IS NOT DISTINCT FROM $2::uuid';

export async function findSubscription(client: PoolClient, id: string): Promise<SubscriptionRow | null> {
  const { rows } = await client.query<SubscriptionRow>(`${SUB_SELECT} WHERE s.id = $1`, [id]);
  return rows[0] ?? null;
}

/** Everything that changes a subscription or one of its bills takes this lock first. */
export async function lockSubscription(client: PoolClient, id: string): Promise<SubscriptionRow | null> {
  await client.query('SELECT 1 FROM subscriptions WHERE id = $1 FOR UPDATE', [id]);
  return findSubscription(client, id);
}

export async function findLiveBySubject(client: PoolClient, subject: Subject): Promise<SubscriptionRow | null> {
  const { rows } = await client.query<SubscriptionRow>(`${SUB_SELECT} WHERE s.ended_at IS NULL AND ${subject.type === 'partner' ? 's.partner_id' : 's.company_id'} = $1`, [subject.id]);
  return rows[0] ?? null;
}

export async function listSubscriptions(
  client: PoolClient,
  issuer: Issuer,
  f: { state: string | null; subjectType: string | null; search: string | null; sortColumn: string; sortDir: 'asc' | 'desc'; page: number; pageSize: number },
): Promise<{ rows: SubscriptionRow[]; total: number }> {
  const where = `WHERE s.ended_at IS NULL AND ${ISSUER} AND ($3::text IS NULL OR st.state = $3) AND ($4::text IS NULL OR s.subject_type = $4)
     AND ($5::text IS NULL OR COALESCE(pt.name, co.name) ILIKE $5 OR p.name ILIKE $5)`;
  const args = [issuer.type, issuer.id, f.state, f.subjectType, f.search];
  const count = await client.query<{ n: number }>(`SELECT count(*)::int AS n ${SUB_FROM} ${where}`, args);
  const { rows } = await client.query<SubscriptionRow>(`${SUB_SELECT} ${where} ORDER BY ${f.sortColumn} ${f.sortDir}, s.id LIMIT $6 OFFSET $7`, [...args, f.pageSize, (f.page - 1) * f.pageSize]);
  return { rows, total: count.rows[0]?.n ?? 0 };
}

export interface SubjectRow {
  id: string;
  name: string;
}

/** A partner does not sell to its own company. */
const NOT_HOUSE = 'NOT EXISTS (SELECT 1 FROM billing_settings b WHERE b.issuer_id = $2 AND b.house_company_id = t.id)';

/** Active customers with no plan, for the picker. A partner only sees its own client companies. */
export async function listCandidates(client: PoolClient, issuer: Issuer, type: Subject['type'], search: string | null, limit: number): Promise<{ rows: SubjectRow[]; total: number }> {
  const table = type === 'partner' ? 'partners' : 'companies';
  const { rows } = await client.query<SubjectRow & { total: number }>(
    `SELECT t.id, t.name, count(*) OVER ()::int AS total FROM ${table} t
      WHERE t.status = 'active' AND ($1::text IS NULL OR t.name ILIKE $1)
        AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.ended_at IS NULL AND ${type === 'partner' ? 's.partner_id' : 's.company_id'} = t.id)
        ${issuer.type === 'partner' ? `AND t.partner_id = $2 AND ${NOT_HOUSE}` : 'AND $2::uuid IS NULL'}
      ORDER BY t.name, t.id LIMIT $3`,
    [search, issuer.id, limit],
  );
  return { rows: rows.map(({ id, name }) => ({ id, name })), total: rows[0]?.total ?? 0 };
}

export async function findSubject(client: PoolClient, issuer: Issuer, subject: Subject): Promise<SubjectRow | null> {
  const { rows } =
    subject.type === 'partner'
      ? await client.query<SubjectRow>('SELECT id, name FROM partners WHERE id = $1', [subject.id])
      : await client.query<SubjectRow>(`SELECT t.id, t.name FROM companies t WHERE t.id = $1 AND ($2::uuid IS NULL OR (t.partner_id = $2 AND ${NOT_HOUSE}))`, [subject.id, issuer.id]);
  return rows[0] ?? null;
}

export async function insertSubscription(
  client: PoolClient,
  s: { issuer: Issuer; subject: Subject; planId: string; trialDays: number | null; period: { anchor: string; start: string; end: string } | null; userId: string | null },
): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO subscriptions (issuer_type, issuer_id, subject_type, partner_id, company_id, plan_id, status, trial_ends_at, anchor_date, current_period_start, current_period_end, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $8::int IS NULL THEN NULL ELSE now() + make_interval(days => $8::int) END, $9, $10, $11, $12, $12)
     ON CONFLICT DO NOTHING RETURNING id`,
    [
      s.issuer.type,
      s.issuer.id,
      s.subject.type,
      s.subject.type === 'partner' ? s.subject.id : null,
      s.subject.type === 'company' ? s.subject.id : null,
      s.planId,
      s.trialDays === null ? 'active' : 'trialing',
      s.trialDays,
      s.period?.anchor ?? null,
      s.period?.start ?? null,
      s.period?.end ?? null,
      s.userId,
    ],
  );
  return rows[0]?.id ?? null;
}

const COLUMNS = {
  planId: 'plan_id',
  nextPlanId: 'next_plan_id',
  status: 'status',
  anchorDate: 'anchor_date',
  periodIndex: 'period_index',
  periodStart: 'current_period_start',
  periodEnd: 'current_period_end',
} as const;
export type SubscriptionPatch = Partial<Record<keyof typeof COLUMNS, string | number | null>> & { cancelledAt?: 'now' | null; endedAt?: 'now'; extendTrialDays?: number };

export async function patchSubscription(client: PoolClient, id: string, patch: SubscriptionPatch, userId: string | null): Promise<void> {
  const args: unknown[] = [id, userId];
  const sets = ['version = version + 1', 'updated_at = now()', 'updated_by = $2'];
  for (const [key, column] of Object.entries(COLUMNS)) {
    const value = patch[key as keyof typeof COLUMNS];
    if (value !== undefined) sets.push(`${column} = $${args.push(value)}`);
  }
  if (patch.cancelledAt !== undefined) sets.push(`cancelled_at = ${patch.cancelledAt === 'now' ? 'now()' : 'NULL'}`);
  if (patch.endedAt) sets.push('ended_at = now()');
  if (patch.extendTrialDays) sets.push(`trial_ends_at = GREATEST(trial_ends_at, now()) + make_interval(days => $${args.push(patch.extendTrialDays)}::int)`);
  await client.query(`UPDATE subscriptions SET ${sets.join(', ')} WHERE id = $1`, args);
}

/** Active subscriptions whose paid period is over, of every seller. */
export async function listDueForRenewal(client: PoolClient): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id FROM subscriptions WHERE ended_at IS NULL AND status = 'active' AND current_period_end < (now() AT TIME ZONE 'Asia/Kolkata')::date ORDER BY current_period_end, id`,
  );
  return rows.map((r) => r.id);
}

export async function clientCount(client: PoolClient, partnerId: string): Promise<number> {
  const { rows } = await client.query<{ n: string }>("SELECT billing_usage('partner', $1, 'limit.companies') AS n", [partnerId]);
  return Number(rows[0]?.n ?? 0);
}

export async function partnerNameOfCompany(client: PoolClient, companyId: string): Promise<{ id: string; name: string } | null> {
  const { rows } = await client.query<{ id: string; name: string }>('SELECT p.id, p.name FROM companies c JOIN partners p ON p.id = c.partner_id WHERE c.id = $1', [companyId]);
  return rows[0] ?? null;
}

// --------------------------------------------------------------------- settings

export interface SettingsRow {
  id: string;
  number_prefix: string;
  next_number: string;
  payment_terms_days: number;
  grace_days: number;
  seller_name: string | null;
  seller_address: string | null;
  seller_tax_id: string | null;
  tax_label: string | null;
  tax_rate: string | null;
  payment_instructions: string | null;
  house_company_id: string | null;
  version: number;
}

const SETTINGS = `SELECT id, number_prefix, next_number::text, payment_terms_days, grace_days, seller_name, seller_address, seller_tax_id, tax_label, tax_rate::text, payment_instructions, house_company_id, version
  FROM billing_settings WHERE issuer_type = $1 AND issuer_id IS NOT DISTINCT FROM $2::uuid`;

/** The platform's row comes from the migration; a partner's is created the first time it is needed. */
export async function getSettings(client: PoolClient, issuer: Issuer, lock = false): Promise<SettingsRow> {
  const read = () => client.query<SettingsRow>(`${SETTINGS}${lock ? ' FOR UPDATE' : ''}`, [issuer.type, issuer.id]);
  let row = (await read()).rows[0];
  if (!row) {
    await client.query('INSERT INTO billing_settings (issuer_type, issuer_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [issuer.type, issuer.id]);
    row = (await read()).rows[0];
  }
  if (!row) throw new Error('billing settings are not visible to this session.');
  return row;
}

export async function updateSettings(client: PoolClient, id: string, s: Omit<SettingsRow, 'id' | 'next_number' | 'version'>, userId: string): Promise<void> {
  await client.query(
    `UPDATE billing_settings SET number_prefix = $2, payment_terms_days = $3, grace_days = $4, seller_name = $5, seller_address = $6, seller_tax_id = $7,
            tax_label = $8, tax_rate = $9, payment_instructions = $10, house_company_id = $12, updated_by = $11, updated_at = now(), version = version + 1 WHERE id = $1`,
    [id, s.number_prefix, s.payment_terms_days, s.grace_days, s.seller_name, s.seller_address, s.seller_tax_id, s.tax_label, s.tax_rate, s.payment_instructions, userId, s.house_company_id],
  );
}

/** An active company of this partner that is not itself billed by it, or null. */
export async function findHouseCompany(client: PoolClient, partnerId: string, companyId: string): Promise<SubjectRow | null> {
  const { rows } = await client.query<SubjectRow>(
    `SELECT c.id, c.name FROM companies c WHERE c.id = $2 AND c.partner_id = $1 AND c.status = 'active'
        AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.company_id = c.id AND s.issuer_id = $1 AND s.ended_at IS NULL)`,
    [partnerId, companyId],
  );
  return rows[0] ?? null;
}

export async function companyName(client: PoolClient, id: string): Promise<string> {
  const { rows } = await client.query<{ name: string }>('SELECT name FROM companies WHERE id = $1', [id]);
  return rows[0]?.name ?? '';
}

export async function takeNumber(client: PoolClient, settingsId: string): Promise<void> {
  await client.query('UPDATE billing_settings SET next_number = next_number + 1 WHERE id = $1', [settingsId]);
}

// ------------------------------------------------------------------------ bills

export interface BillRow {
  id: string;
  issuer_type: 'platform' | 'partner';
  issuer_id: string | null;
  number: string;
  subscription_id: string;
  subject_type: 'partner' | 'company';
  subject_id: string;
  subject_name: string;
  plan_id: string;
  plan_name: string;
  billing_cycle: 'month' | 'year';
  kind: 'activation' | 'period';
  status: 'open' | 'paid' | 'void';
  issued_on: string;
  due_on: string;
  period_start: string | null;
  period_end: string | null;
  base_price: string;
  price_per_client: string;
  client_count: number;
  subtotal: string;
  tax_label: string | null;
  tax_rate: string | null;
  tax_amount: string;
  total: string;
  credit_applied: string;
  /** `total` less the credit: what the customer pays. */
  payable: string;
  currency: string;
  paid_on: string | null;
  paid_via: 'gateway' | 'manual' | 'credit' | null;
  payment_reference: string | null;
  void_reason: string | null;
  seller_name: string | null;
  seller_address: string | null;
  seller_tax_id: string | null;
}

const BILL_SELECT = `
  SELECT i.id, i.issuer_type, i.issuer_id, i.number, i.subscription_id, s.subject_type, COALESCE(s.partner_id, s.company_id) AS subject_id, i.subject_name,
         i.plan_id, i.plan_name, i.billing_cycle, i.kind, i.status, i.issued_on::text, i.due_on::text, i.period_start::text, i.period_end::text,
         i.base_price::text, i.price_per_client::text, i.client_count, i.subtotal::text, i.tax_label, i.tax_rate::text, i.tax_amount::text, i.total::text, i.credit_applied::text, (i.total - i.credit_applied)::text AS payable,
         i.currency, i.paid_on::text, i.paid_via, i.payment_reference, i.void_reason, i.seller_name, i.seller_address, i.seller_tax_id
    FROM billing_invoices i JOIN subscriptions s ON s.id = i.subscription_id`;

export async function findBill(client: PoolClient, id: string): Promise<BillRow | null> {
  const { rows } = await client.query<BillRow>(`${BILL_SELECT} WHERE i.id = $1`, [id]);
  return rows[0] ?? null;
}

/** Bills of every subscription this customer has had, newest first. */
export async function listBillsOfSubject(client: PoolClient, subject: Subject, issuer: Issuer): Promise<BillRow[]> {
  const { rows } = await client.query<BillRow>(
    `${BILL_SELECT} WHERE ${subject.type === 'partner' ? 's.partner_id' : 's.company_id'} = $1 AND i.issuer_type = $2 AND i.issuer_id IS NOT DISTINCT FROM $3::uuid
      ORDER BY i.issued_on DESC, i.created_at DESC LIMIT 100`,
    [subject.id, issuer.type, issuer.id],
  );
  return rows;
}

export async function listBills(
  client: PoolClient,
  issuer: Issuer,
  f: { status: string | null; search: string | null; sortColumn: string; sortDir: 'asc' | 'desc'; page: number; pageSize: number },
): Promise<{ rows: BillRow[]; total: number }> {
  const where = `WHERE i.issuer_type = $1 AND i.issuer_id IS NOT DISTINCT FROM $2::uuid
     AND ($3::text IS NULL OR CASE WHEN $3 = 'overdue' THEN i.status = 'open' AND i.due_on < (now() AT TIME ZONE 'Asia/Kolkata')::date ELSE i.status = $3 END)
     AND ($4::text IS NULL OR i.number ILIKE $4 OR i.subject_name ILIKE $4)`;
  const args = [issuer.type, issuer.id, f.status, f.search];
  const count = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM billing_invoices i ${where}`, args);
  const { rows } = await client.query<BillRow>(`${BILL_SELECT} ${where} ORDER BY ${f.sortColumn} ${f.sortDir}, i.id LIMIT $5 OFFSET $6`, [...args, f.pageSize, (f.page - 1) * f.pageSize]);
  return { rows, total: count.rows[0]?.n ?? 0 };
}

export interface NewBill {
  issuer: Issuer;
  number: string;
  subscriptionId: string;
  planId: string;
  planName: string;
  billingCycle: string;
  subjectName: string;
  settings: SettingsRow;
  kind: 'activation' | 'period';
  issuedOn: string;
  dueOn: string;
  period: { start: string; end: string } | null;
  basePrice: string;
  pricePerClient: string;
  clientCount: number;
  subtotal: string;
  taxAmount: string;
  total: string;
}

export async function insertBill(client: PoolClient, b: NewBill): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO billing_invoices (issuer_type, issuer_id, number, subscription_id, plan_id, plan_name, billing_cycle, subject_name, seller_name, seller_address, seller_tax_id,
        kind, issued_on, due_on, period_start, period_end, base_price, price_per_client, client_count, subtotal, tax_label, tax_rate, tax_amount, total)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24) RETURNING id`,
    [
      b.issuer.type, b.issuer.id, b.number, b.subscriptionId, b.planId, b.planName, b.billingCycle, b.subjectName, b.settings.seller_name, b.settings.seller_address, b.settings.seller_tax_id,
      b.kind, b.issuedOn, b.dueOn, b.period?.start ?? null, b.period?.end ?? null, b.basePrice, b.pricePerClient, b.clientCount, b.subtotal, b.settings.tax_label, b.settings.tax_rate, b.taxAmount, b.total,
    ],
  );
  return rows[0]!.id;
}

export async function markBillPaid(client: PoolClient, id: string, p: { paidOn: string; via: 'gateway' | 'manual' | 'credit'; reference: string; period: { start: string; end: string } | null }, userId: string | null): Promise<void> {
  await client.query(
    `UPDATE billing_invoices SET status = 'paid', paid_on = $2, paid_via = $3, payment_reference = $4, period_start = COALESCE(period_start, $5), period_end = COALESCE(period_end, $6),
            updated_by = $7, updated_at = now() WHERE id = $1`,
    [id, p.paidOn, p.via, p.reference, p.period?.start ?? null, p.period?.end ?? null, userId],
  );
}

export async function setCredit(client: PoolClient, id: string, amount: string): Promise<void> {
  await client.query('UPDATE billing_invoices SET credit_applied = $2 WHERE id = $1', [id, amount]);
}

export async function voidBill(client: PoolClient, id: string, reason: string, userId: string | null): Promise<void> {
  await client.query("UPDATE billing_invoices SET status = 'void', void_reason = $2, updated_by = $3, updated_at = now() WHERE id = $1", [id, reason, userId]);
}

export async function findOpenActivation(client: PoolClient, subscriptionId: string): Promise<BillRow | null> {
  const { rows } = await client.query<BillRow>(`${BILL_SELECT} WHERE i.subscription_id = $1 AND i.status = 'open' AND i.kind = 'activation'`, [subscriptionId]);
  return rows[0] ?? null;
}

// ------------------------------------------------------------- payment attempts

export interface AttemptRow {
  id: string;
  billing_invoice_id: string;
  gateway: string;
  gateway_ref: string;
  status: 'pending' | 'succeeded' | 'failed' | 'unapplied';
  amount: string;
}

export async function insertAttempt(client: PoolClient, a: { billId: string; gateway: string; ref: string; amount: string; userId: string | null }): Promise<void> {
  await client.query('INSERT INTO payment_attempts (billing_invoice_id, gateway, gateway_ref, amount, created_by) VALUES ($1, $2, $3, $4, $5)', [a.billId, a.gateway, a.ref, a.amount, a.userId]);
}

export async function findAttempt(client: PoolClient, gateway: string, ref: string, lock = false): Promise<AttemptRow | null> {
  const { rows } = await client.query<AttemptRow>(
    `SELECT id, billing_invoice_id, gateway, gateway_ref, status, amount::text FROM payment_attempts WHERE gateway = $1 AND gateway_ref = $2${lock ? ' FOR UPDATE' : ''}`,
    [gateway, ref],
  );
  return rows[0] ?? null;
}

export async function setAttemptStatus(client: PoolClient, id: string, status: AttemptRow['status'], payload: unknown): Promise<void> {
  await client.query('UPDATE payment_attempts SET status = $2, payload = $3::jsonb, updated_at = now() WHERE id = $1', [id, status, JSON.stringify(payload)]);
}
