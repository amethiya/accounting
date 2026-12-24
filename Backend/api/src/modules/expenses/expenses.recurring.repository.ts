import type { ExpenseRecurringListQuery, RecurringPauseReason, RecurringStatus, RecurringUnit } from '@books/shared';
import type { PoolClient } from 'pg';

/**
 * T-1506: data access for `expense_recurring_profiles`. Queries only; the rules are in the service.
 * Every query names the company (RLS is the second line, not the first). No DELETE exists for the
 * table (REVOKE DELETE, T-1301): a profile ends instead.
 */
export interface ProfileRow {
  id: string;
  name: string;
  status: RecurringStatus;
  pausedReason: RecurringPauseReason | null;
  partyId: string | null;
  partyName: string | null;
  template: unknown;
  intervalUnit: RecurringUnit;
  intervalCount: number;
  dayOfMonth: number | null;
  startDate: string;
  endDate: string | null;
  maxOccurrences: number | null;
  nextRunDate: string | null;
  generatedCount: number;
  ownerUserId: string;
  ownerName: string;
  lastRunAt: string | null;
  lastErrorCode: string | null;
  lastErrorAt: string | null;
  version: number;
  createdAt: string;
}

const TS = (col: string): string => `to_char(${col} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const D = (col: string): string => `to_char(${col}, 'YYYY-MM-DD')`;

const SELECT = `
  p.id, p.name, p.status, p.paused_reason, p.party_id, c.name AS party_name, p.template,
  p.interval_unit, p.interval_count::int AS interval_count, p.day_of_month::int AS day_of_month,
  ${D('p.start_date')} AS start_date, ${D('p.end_date')} AS end_date, p.max_occurrences,
  ${D('p.next_run_date')} AS next_run_date, p.generated_count, p.owner_user_id, u.full_name AS owner_name,
  ${TS('p.last_run_at')} AS last_run_at, p.last_error_code, ${TS('p.last_error_at')} AS last_error_at,
  p.version, ${TS('p.created_at')} AS created_at
  FROM expense_recurring_profiles p
  LEFT JOIN parties c ON c.company_id = p.company_id AND c.id = p.party_id
  JOIN users u ON u.id = p.owner_user_id`;

function map(r: Record<string, unknown>): ProfileRow {
  return {
    id: r.id as string,
    name: r.name as string,
    status: r.status as RecurringStatus,
    pausedReason: r.paused_reason as RecurringPauseReason | null,
    partyId: r.party_id as string | null,
    partyName: r.party_name as string | null,
    template: r.template,
    intervalUnit: r.interval_unit as RecurringUnit,
    intervalCount: r.interval_count as number,
    dayOfMonth: r.day_of_month as number | null,
    startDate: r.start_date as string,
    endDate: r.end_date as string | null,
    maxOccurrences: r.max_occurrences as number | null,
    nextRunDate: r.next_run_date as string | null,
    generatedCount: r.generated_count as number,
    ownerUserId: r.owner_user_id as string,
    ownerName: r.owner_name as string,
    lastRunAt: r.last_run_at as string | null,
    lastErrorCode: r.last_error_code as string | null,
    lastErrorAt: r.last_error_at as string | null,
    version: r.version as number,
    createdAt: r.created_at as string,
  };
}

export async function findProfile(client: PoolClient, companyId: string, id: string, forUpdate = false): Promise<ProfileRow | null> {
  const { rows } = await client.query(
    `SELECT ${SELECT} WHERE p.company_id = $1 AND p.id = $2${forUpdate ? ' FOR UPDATE OF p' : ''}`,
    [companyId, id],
  );
  return rows[0] ? map(rows[0]) : null;
}

const SORT = { name: 'lower(p.name)', nextRunDate: 'p.next_run_date' } as const;

export async function listProfiles(client: PoolClient, companyId: string, q: ExpenseRecurringListQuery): Promise<{ rows: ProfileRow[]; total: number }> {
  const params: unknown[] = [companyId];
  const where = ['p.company_id = $1'];
  const add = (sql: string, value: unknown): void => {
    params.push(value);
    where.push(sql.replaceAll('?', `$${params.length}`));
  };
  if (q.status) add('p.status = ?::recurring_status', q.status);
  if (q.partyId) add('p.party_id = ?::uuid', q.partyId);
  if (q.search) add('(p.name ILIKE ? OR c.name ILIKE ?)', `%${q.search.replace(/[\\%_]/g, '\\$&')}%`);
  const whereSql = where.join(' AND ');
  const total = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM expense_recurring_profiles p LEFT JOIN parties c ON c.company_id = p.company_id AND c.id = p.party_id WHERE ${whereSql}`,
    params,
  );
  const dir = q.order === 'asc' ? 'ASC' : 'DESC';
  const { rows } = await client.query(
    `SELECT ${SELECT} WHERE ${whereSql} ORDER BY ${SORT[q.sort]} ${dir} NULLS LAST, p.created_at, p.id LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`,
    params,
  );
  return { rows: rows.map(map), total: Number(total.rows[0]?.n ?? '0') };
}

export async function listActive(client: PoolClient, companyId: string): Promise<ProfileRow[]> {
  const { rows } = await client.query(`SELECT ${SELECT} WHERE p.company_id = $1 AND p.status = 'active' ORDER BY p.name, p.id`, [companyId]);
  return rows.map(map);
}

export interface ProfileWrite {
  name: string;
  partyId: string | null;
  template: unknown;
  intervalUnit: RecurringUnit;
  intervalCount: number;
  dayOfMonth: number | null;
  startDate: string;
  endDate: string | null;
  maxOccurrences: number | null;
  nextRunDate: string | null;
}

export async function insertProfile(client: PoolClient, companyId: string, w: ProfileWrite, userId: string): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO expense_recurring_profiles
       (company_id, name, party_id, template, interval_unit, interval_count, day_of_month, start_date, end_date,
        max_occurrences, next_run_date, owner_user_id, created_by)
     VALUES ($1, $2, $3, $4::jsonb, $5::recurring_unit, $6, $7, $8::date, $9::date, $10, $11::date, $12, $12)
     RETURNING id`,
    [companyId, w.name, w.partyId, JSON.stringify(w.template), w.intervalUnit, w.intervalCount, w.dayOfMonth, w.startDate, w.endDate, w.maxOccurrences, w.nextRunDate, userId],
  );
  return rows[0]!.id;
}

/** A configuration edit: bumps the version, reassigns the owner to the editor (D4) and clears nothing else. */
export async function updateProfile(client: PoolClient, companyId: string, id: string, w: ProfileWrite, userId: string): Promise<void> {
  await client.query(
    `UPDATE expense_recurring_profiles SET
       name = $3, party_id = $4, template = $5::jsonb, interval_unit = $6::recurring_unit, interval_count = $7,
       day_of_month = $8, start_date = $9::date, end_date = $10::date, max_occurrences = $11, next_run_date = $12::date,
       owner_user_id = $13, updated_by = $13, updated_at = now(), version = version + 1
     WHERE company_id = $1 AND id = $2`,
    [companyId, id, w.name, w.partyId, JSON.stringify(w.template), w.intervalUnit, w.intervalCount, w.dayOfMonth, w.startDate, w.endDate, w.maxOccurrences, w.nextRunDate, userId],
  );
}

/** Lifecycle writes. `status` and `paused_reason` always move together (the table CHECKs it). */
export async function setState(
  client: PoolClient,
  companyId: string,
  id: string,
  s: { status: RecurringStatus; pausedReason: RecurringPauseReason | null; nextRunDate: string | null; lastErrorCode?: string | null; clearError?: boolean },
  userId: string,
  bumpVersion: boolean,
): Promise<void> {
  await client.query(
    `UPDATE expense_recurring_profiles SET
       status = $3::recurring_status, paused_reason = $4::recurring_pause_reason, next_run_date = $5::date,
       last_error_code = CASE WHEN $7::boolean THEN NULL WHEN $6::text IS NOT NULL THEN $6 ELSE last_error_code END,
       last_error_at = CASE WHEN $7::boolean THEN NULL WHEN $6::text IS NOT NULL THEN now() ELSE last_error_at END,
       updated_by = $8, updated_at = now(), version = version + CASE WHEN $9::boolean THEN 1 ELSE 0 END
     WHERE company_id = $1 AND id = $2`,
    [companyId, id, s.status, s.pausedReason, s.nextRunDate, s.lastErrorCode ?? null, s.clearError === true, userId, bumpVersion],
  );
}

/** Progress after a generation run: not a configuration change, so the version stays. */
export async function recordRun(
  client: PoolClient,
  companyId: string,
  id: string,
  r: { nextRunDate: string | null; generatedCount: number; ended: boolean },
): Promise<void> {
  await client.query(
    `UPDATE expense_recurring_profiles SET
       next_run_date = $3::date, generated_count = $4, last_run_at = now(),
       status = CASE WHEN $5::boolean THEN 'ended'::recurring_status ELSE status END,
       last_error_code = NULL, last_error_at = NULL, updated_at = now()
     WHERE company_id = $1 AND id = $2`,
    [companyId, id, r.nextRunDate, r.generatedCount, r.ended],
  );
}

/** The expense already generated for this occurrence, if any (the unique index is the backstop). */
export async function findDraftForOccurrence(client: PoolClient, companyId: string, profileId: string, occurrence: string): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id FROM expenses WHERE company_id = $1 AND recurring_profile_id = $2 AND recurring_occurrence = $3::date`,
    [companyId, profileId, occurrence],
  );
  return rows[0]?.id ?? null;
}

/** Scan read (platform scope): active profiles due on or before `today`, with the ids the per-profile run needs. */
export async function listDue(client: PoolClient, today: string): Promise<Array<{ id: string; companyId: string; ownerUserId: string }>> {
  const { rows } = await client.query<{ id: string; company_id: string; owner_user_id: string }>(
    `SELECT id, company_id, owner_user_id FROM expense_recurring_profiles
      WHERE status = 'active' AND next_run_date <= $1::date ORDER BY next_run_date, id`,
    [today],
  );
  return rows.map((r) => ({ id: r.id, companyId: r.company_id, ownerUserId: r.owner_user_id }));
}

/** Seed lookup by name, within the company. */
export async function findIdByName(client: PoolClient, companyId: string, name: string): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>(`SELECT id FROM expense_recurring_profiles WHERE company_id = $1 AND name = $2`, [companyId, name]);
  return rows[0]?.id ?? null;
}

/** Category names for the profile view (by id, within the company). */
export async function categoryNames(client: PoolClient, companyId: string, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { rows } = await client.query<{ id: string; name: string }>(`SELECT id, name FROM expense_categories WHERE company_id = $1 AND id = ANY($2::uuid[])`, [companyId, ids]);
  return new Map(rows.map((r) => [r.id, r.name]));
}
