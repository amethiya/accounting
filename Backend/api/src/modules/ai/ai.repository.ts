import type { AiFeature, AiProblem, AiProvider, AiRun, AiSettingsBody } from '@books/shared';
import type { PoolClient } from 'pg';

/** The AI tables. Money stays text: prices in dollars per million tokens, costs in rupees. */
export interface SettingsRow {
  version: number;
  on: boolean;
  provider: AiProvider;
  baseUrl: string | null;
  small: { name: string; priceIn: string; priceOut: string };
  reading: { name: string; priceIn: string; priceOut: string };
  rupeesPerDollar: string;
  monthlyLimit: string;
  companyLimit: string;
  keyEncrypted: string | null;
  keyEnding: string | null;
  testedAt: Date | null;
  testOk: boolean | null;
}

const SETTINGS = `version, is_on AS "on", provider, base_url AS "baseUrl",
  json_build_object('name', small_model, 'priceIn', trim_scale(small_price_in)::text, 'priceOut', trim_scale(small_price_out)::text) AS small,
  json_build_object('name', reading_model, 'priceIn', trim_scale(reading_price_in)::text, 'priceOut', trim_scale(reading_price_out)::text) AS reading,
  trim_scale(rupees_per_dollar)::text AS "rupeesPerDollar", trim_scale(monthly_limit)::text AS "monthlyLimit", trim_scale(company_limit)::text AS "companyLimit",
  key_encrypted AS "keyEncrypted", key_ending AS "keyEnding", tested_at AS "testedAt", test_ok AS "testOk"`;

export async function settings(client: PoolClient, lock = false): Promise<SettingsRow> {
  const { rows } = await client.query<SettingsRow>(`SELECT ${SETTINGS} FROM ai_settings WHERE id = 1${lock ? ' FOR UPDATE' : ''}`);
  const [row] = rows;
  if (!row) throw new Error('The AI settings row is missing.');
  return row;
}

export async function saveSettings(client: PoolClient, b: AiSettingsBody, keepKey: boolean, userId: string): Promise<void> {
  await client.query(
    `UPDATE ai_settings SET provider = $1, base_url = $2, small_model = $3, small_price_in = $4, small_price_out = $5, reading_model = $6, reading_price_in = $7, reading_price_out = $8,
            rupees_per_dollar = $9, monthly_limit = $10, company_limit = $11,
            is_on = is_on AND $12, key_encrypted = CASE WHEN $12 THEN key_encrypted END, key_ending = CASE WHEN $12 THEN key_ending END,
            tested_at = NULL, test_ok = NULL, version = version + 1, updated_by = $13, updated_at = now() WHERE id = 1`,
    [b.provider, b.provider === 'other' ? b.baseUrl : null, b.small.name, b.small.priceIn, b.small.priceOut, b.reading.name, b.reading.priceIn, b.reading.priceOut, b.rupeesPerDollar, b.monthlyLimit, b.companyLimit, keepKey, userId],
  );
}

export async function saveKey(client: PoolClient, sealed: string | null, ending: string | null, userId: string): Promise<void> {
  await client.query(
    'UPDATE ai_settings SET key_encrypted = $1, key_ending = $2, is_on = is_on AND $1::text IS NOT NULL, tested_at = NULL, test_ok = NULL, version = version + 1, updated_by = $3, updated_at = now() WHERE id = 1',
    [sealed, ending, userId],
  );
}
export async function setOn(client: PoolClient, on: boolean, userId: string): Promise<void> {
  await client.query('UPDATE ai_settings SET is_on = $1, version = version + 1, updated_by = $2, updated_at = now() WHERE id = 1', [on, userId]);
}
export async function saveTest(client: PoolClient, version: number, ok: boolean): Promise<void> {
  await client.query('UPDATE ai_settings SET tested_at = now(), test_ok = $2 WHERE id = 1 AND version = $1', [version, ok]);
}

// ------------------------------------------------------------------ agreements

export interface AgreementRow {
  agreed: boolean;
  side: 'owner' | 'firm';
  name: string;
  at: Date;
}
export async function agreement(client: PoolClient, companyId: string): Promise<AgreementRow | null> {
  const { rows } = await client.query<AgreementRow>(
    `SELECT a.agreed, a.agreed_by_side AS side, u.full_name AS name, a.changed_at AS at FROM ai_agreements a LEFT JOIN users u ON u.id = a.changed_by WHERE a.company_id = $1`,
    [companyId],
  );
  return rows[0] ?? null;
}
export async function saveAgreement(client: PoolClient, companyId: string, a: { agreed: boolean; side: 'owner' | 'firm'; userId: string }): Promise<void> {
  await client.query(
    `INSERT INTO ai_agreements (company_id, agreed, agreed_by_side, changed_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (company_id) DO UPDATE SET agreed = $2, agreed_by_side = $3, changed_by = $4, changed_at = now()`,
    [companyId, a.agreed, a.side, a.userId],
  );
}

// ------------------------------------------------------------------ runs

export interface RunRow {
  id: string;
  companyId: string | null;
  caFirmId: string | null;
  feature: AiFeature;
  input: unknown;
  state: AiRun['state'];
  problem: AiProblem | null;
  result: unknown;
  decided: 'accepted' | 'dismissed' | null;
  createdBy: string;
  createdAt: Date;
}
const RUN = `id, company_id AS "companyId", ca_firm_id AS "caFirmId", feature, input, state, problem, result, decided, created_by AS "createdBy", created_at AS "createdAt"`;

export async function insertRun(client: PoolClient, r: { companyId: string | null; caFirmId: string | null; feature: AiFeature; input: unknown; userId: string }): Promise<RunRow> {
  const { rows } = await client.query<RunRow>(
    `INSERT INTO ai_runs (company_id, ca_firm_id, feature, input, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING ${RUN}`,
    [r.companyId, r.caFirmId, r.feature, JSON.stringify(r.input), r.userId],
  );
  return rows[0]!;
}
export async function findRun(client: PoolClient, id: string, lock = false): Promise<RunRow | null> {
  const { rows } = await client.query<RunRow>(`SELECT ${RUN} FROM ai_runs WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
  return rows[0] ?? null;
}
/** The person's own last good answer in the same place. */
export async function latestRun(client: PoolClient, w: { companyId: string | null; caFirmId: string | null; userId: string; feature: AiFeature }): Promise<RunRow | null> {
  const { rows } = await client.query<RunRow>(
    `SELECT ${RUN} FROM ai_runs WHERE created_by = $1 AND feature = $2 AND company_id IS NOT DISTINCT FROM $3 AND ca_firm_id IS NOT DISTINCT FROM $4 AND state = 'done' ORDER BY created_at DESC LIMIT 1`,
    [w.userId, w.feature, w.companyId, w.caFirmId],
  );
  return rows[0] ?? null;
}
/** An answer about the same paper that is still good, so nobody pays for it twice. */
export async function answerFor(client: PoolClient, companyId: string, feature: AiFeature, input: unknown): Promise<RunRow | null> {
  const { rows } = await client.query<RunRow>(
    `SELECT ${RUN} FROM ai_runs WHERE company_id = $1 AND feature = $2 AND input = $3::jsonb AND state <> 'failed' AND created_at > now() - interval '30 days' ORDER BY created_at DESC LIMIT 1`,
    [companyId, feature, JSON.stringify(input)],
  );
  return rows[0] ?? null;
}

export interface Spent {
  provider: string | null;
  model: string | null;
  input: number;
  output: number;
  cost: string;
}
export async function finishRun(client: PoolClient, id: string, end: { problem: AiProblem } | { result: unknown }, spent: Spent): Promise<void> {
  const problem = 'problem' in end ? end.problem : null;
  await client.query(
    `UPDATE ai_runs SET state = $2, problem = $3, result = $4, provider = $5, model = $6, input_tokens = input_tokens + $7, output_tokens = output_tokens + $8, cost = cost + $9, finished_at = now()
      WHERE id = $1 AND state = 'waiting'`,
    [id, problem ? 'failed' : 'done', problem, 'result' in end ? JSON.stringify(end.result) : null, spent.provider, spent.model, spent.input, spent.output, spent.cost],
  );
}
export async function decideRun(client: PoolClient, id: string, decision: 'accepted' | 'dismissed', userId: string): Promise<void> {
  await client.query('UPDATE ai_runs SET decided = $2, decided_by = $3, decided_at = now() WHERE id = $1', [id, decision, userId]);
}
export async function waitingRuns(client: PoolClient): Promise<{ id: string; old: boolean }[]> {
  const { rows } = await client.query<{ id: string; old: boolean }>(`SELECT id, created_at < now() - interval '1 day' AS old FROM ai_runs WHERE state = 'waiting' AND created_at < now() - interval '10 minutes' ORDER BY created_at LIMIT 500`);
  return rows;
}

// ------------------------------------------------------------------ money and use

const MONTH_START = `(date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')`;

export async function spentThisMonth(client: PoolClient, companyId: string | null): Promise<{ all: string; company: string }> {
  const { rows } = await client.query<{ all: string; company: string }>(
    `SELECT COALESCE(sum(cost), 0)::text AS "all", COALESCE(sum(cost) FILTER (WHERE company_id = $1), 0)::text AS company FROM ai_runs WHERE created_at >= ${MONTH_START}`,
    [companyId],
  );
  return rows[0]!;
}

export async function usageByFeature(client: PoolClient) {
  const { rows } = await client.query<{ feature: AiFeature; asked: number; failed: number; accepted: number; dismissed: number; cost: string }>(
    `SELECT feature, count(*)::int AS asked, count(*) FILTER (WHERE state = 'failed')::int AS failed, count(*) FILTER (WHERE decided = 'accepted')::int AS accepted,
            count(*) FILTER (WHERE decided = 'dismissed')::int AS dismissed, sum(cost)::numeric(14,2)::text AS cost
       FROM ai_runs WHERE created_at >= ${MONTH_START} GROUP BY feature ORDER BY sum(cost) DESC, feature`,
  );
  return rows;
}
export async function usageByCompany(client: PoolClient, limit: number) {
  const { rows } = await client.query<{ id: string; name: string; asked: number; cost: string }>(
    `SELECT c.id, c.name, count(*)::int AS asked, sum(r.cost)::numeric(14,2)::text AS cost FROM ai_runs r JOIN companies c ON c.id = r.company_id
      WHERE r.created_at >= ${MONTH_START} GROUP BY c.id, c.name ORDER BY sum(r.cost) DESC, c.name LIMIT $1`,
    [limit],
  );
  return rows;
}
export async function companiesAgreed(client: PoolClient): Promise<number> {
  const { rows } = await client.query<{ n: number }>('SELECT count(*)::int AS n FROM ai_agreements WHERE agreed');
  return rows[0]!.n;
}
