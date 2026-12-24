import type { CompanyMonthListBody, FirmMonthList, MonthPaperKind, PracticeMonthListQuery, PracticeMonthListResponse } from '@books/shared';
import type { PoolClient } from 'pg';

import { REACH, reachOf, type FirmScope } from './customer-portal.uploads.repository.js';
import { escapeLike } from '../../lib/sql.js';

/** SQL for the monthly paper list (0078). No business rules beyond which list applies and when a kind is complete. */

export interface ListRow {
  mode: 'firm' | 'own' | 'off';
  /** Null when nothing is asked. */
  kinds: MonthPaperKind[] | null;
  dueDay: number | null;
  startMonth: string | null;
  firmName: string;
}

/**
 * The list in force for each company its managing firm actively looks after: its own, else the firm's. With the firm's
 * list, a customer that came later is not asked for the months before it came.
 */
const LISTS = `SELECT c.id AS company_id, c.name, c.ca_firm_id, f0.name AS firm_name, coalesce(o.mode, 'firm') AS mode,
    CASE coalesce(o.mode, 'firm') WHEN 'own' THEN o.kinds WHEN 'firm' THEN CASE WHEN f.enabled THEN f.kinds END END AS kinds,
    CASE WHEN o.mode = 'own' THEN o.due_day ELSE f.due_day END AS due_day,
    CASE WHEN o.mode = 'own' THEN o.start_month ELSE GREATEST(f.start_month, to_char(e.assigned_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM')) END AS start_month
  FROM companies c
  JOIN ca_firms f0 ON f0.id = c.ca_firm_id
  JOIN ca_firm_clients e ON e.company_id = c.id AND e.ca_firm_id = c.ca_firm_id AND e.status = 'active'
  LEFT JOIN firm_paper_lists f ON f.ca_firm_id = c.ca_firm_id
  LEFT JOIN company_paper_lists o ON o.company_id = c.id`;

/**
 * One row per company, month and kind that is asked for. A bank statement completes its kind by arriving; the other kinds
 * need someone to say "that is all". A paper that must be sent again does not count. "That is all" ends when every paper it
 * was said about was taken back or must be sent again. `periods` names the parameter with the months.
 */
const itemsOf = (periods: string): string => `SELECT l.company_id, p.period, k.kind, k.n AS sort, coalesce(s.papers, 0) AS papers, m.note, m.marked_at, m.marked_by,
    CASE WHEN m.state = 'none' AND s.papers > 0 THEN 'all'
         WHEN m.state = 'none' OR (m.state = 'all' AND NOT s.lapsed) THEN m.state
         WHEN k.kind = 'bank_statement' AND s.fresh > 0 THEN 'all'
         WHEN m.state = 'again' THEN 'again'
         WHEN s.papers > 0 THEN 'sent'
         ELSE 'missing' END AS state
  FROM lists l
  CROSS JOIN unnest(${periods}::text[]) AS p(period)
  CROSS JOIN LATERAL unnest(l.kinds) WITH ORDINALITY AS k(kind, n)
  LEFT JOIN paper_months m ON m.company_id = l.company_id AND m.period = p.period AND m.kind = k.kind
  LEFT JOIN LATERAL (
    SELECT count(*) FILTER (WHERE x.counts)::int AS papers,
           count(*) FILTER (WHERE x.counts AND (m.state IS NULL OR m.state NOT IN ('again', 'open') OR x.created_at > m.marked_at))::int AS fresh,
           coalesce(bool_or(NOT x.counts AND x.created_at <= m.marked_at) AND NOT bool_or(x.counts AND x.created_at <= m.marked_at), false) AS lapsed
      FROM (SELECT u.created_at, u.deleted_at IS NULL AND u.status <> 'resend' AS counts
              FROM customer_uploads u WHERE u.company_id = l.company_id AND u.period = p.period AND u.kind = k.kind) x
  ) s ON true
  WHERE p.period >= l.start_month`;

export async function findList(client: PoolClient, companyId: string): Promise<ListRow | null> {
  const { rows } = await client.query<ListRow>(
    `WITH lists AS (${LISTS} WHERE c.id = $1)
     SELECT mode, kinds, due_day AS "dueDay", start_month AS "startMonth", firm_name AS "firmName" FROM lists`,
    [companyId],
  );
  return rows[0] ?? null;
}

export interface ItemRow {
  period: string;
  kind: MonthPaperKind;
  state: 'missing' | 'sent' | 'all' | 'none' | 'again';
  papers: number;
  note: string | null;
  markedAt: Date | null;
  markedByName: string | null;
}

export async function listItems(client: PoolClient, companyId: string, periods: string[]): Promise<ItemRow[]> {
  const { rows } = await client.query<ItemRow>(
    `WITH lists AS (${LISTS} WHERE c.id = $1), items AS (${itemsOf('$2')})
     SELECT i.period, i.kind, i.state, i.papers, i.note, i.marked_at AS "markedAt", u.full_name AS "markedByName"
       FROM items i LEFT JOIN users u ON u.id = i.marked_by ORDER BY i.period DESC, i.sort`,
    [companyId, periods],
  );
  return rows;
}

export async function mark(
  client: PoolClient,
  companyId: string,
  m: { period: string; kind: MonthPaperKind; state: 'all' | 'none' | 'again' | 'open'; note: string | null; userId: string },
): Promise<void> {
  await client.query(
    `INSERT INTO paper_months (company_id, period, kind, state, note, marked_by, marked_at) VALUES ($1, $2, $3, $4, $5, $6, now())
     ON CONFLICT (company_id, period, kind) DO UPDATE SET state = EXCLUDED.state, note = EXCLUDED.note, marked_by = EXCLUDED.marked_by, marked_at = EXCLUDED.marked_at`,
    [companyId, m.period, m.kind, m.state, m.note, m.userId],
  );
}

export async function saveCompanyList(client: PoolClient, companyId: string, body: CompanyMonthListBody, userId: string): Promise<void> {
  const own = body.mode === 'own' ? body : null;
  await client.query(
    `INSERT INTO company_paper_lists (company_id, mode, kinds, due_day, start_month, updated_by) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (company_id) DO UPDATE SET mode = EXCLUDED.mode, kinds = EXCLUDED.kinds, due_day = EXCLUDED.due_day,
       start_month = EXCLUDED.start_month, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [companyId, body.mode, own?.kinds ?? null, own?.dueDay ?? null, own?.startMonth ?? null, userId],
  );
}

// ------------------------------------------------------------------ the firm

export async function findFirmList(client: PoolClient, firmId: string): Promise<FirmMonthList | null> {
  const { rows } = await client.query<FirmMonthList>(
    'SELECT enabled, kinds, due_day AS "dueDay", start_month AS "startMonth" FROM firm_paper_lists WHERE ca_firm_id = $1',
    [firmId],
  );
  return rows[0] ?? null;
}

export async function countDifferent(client: PoolClient, firmId: string): Promise<number> {
  const { rows } = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM company_paper_lists o JOIN companies c ON c.id = o.company_id JOIN ca_firm_clients e ON e.company_id = c.id AND e.ca_firm_id = $1 AND e.status = 'active'
      WHERE c.ca_firm_id = $1 AND o.mode <> 'firm'`,
    [firmId],
  );
  return rows[0]!.n;
}

export async function saveFirmList(client: PoolClient, firmId: string, list: FirmMonthList, userId: string): Promise<void> {
  await client.query(
    `INSERT INTO firm_paper_lists (ca_firm_id, enabled, kinds, due_day, start_month, updated_by) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (ca_firm_id) DO UPDATE SET enabled = EXCLUDED.enabled, kinds = EXCLUDED.kinds, due_day = EXCLUDED.due_day,
       start_month = EXCLUDED.start_month, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [firmId, list.enabled, list.kinds, list.dueDay, list.startMonth, userId],
  );
}

interface CustomerDb {
  company_id: string;
  name: string;
  due_on: string | null;
  state: 'open' | 'late' | 'complete' | 'off';
  items: { kind: MonthPaperKind; state: ItemRow['state']; papers: number }[] | null;
}

/** Every customer in reach for one month. `$1`, `$2` = reach, `$3` = the month (as a list), `$4` = today. */
const CUSTOMERS = `WITH lists AS (${LISTS} WHERE c.ca_firm_id = $1::uuid AND c.id IN (${REACH})),
  items AS (${itemsOf('$3')}),
  months AS (
    SELECT company_id, bool_and(state IN ('all', 'none')) AS complete, jsonb_agg(jsonb_build_object('kind', kind, 'state', state, 'papers', papers) ORDER BY sort) AS items
      FROM items GROUP BY company_id
  ),
  customers AS (
    SELECT l.company_id, l.name, m.items, d.due_on,
           CASE WHEN m.company_id IS NULL THEN 'off' WHEN m.complete THEN 'complete' WHEN d.due_on < $4::date THEN 'late' ELSE 'open' END AS state
      FROM lists l
      LEFT JOIN months m ON m.company_id = l.company_id
      LEFT JOIN LATERAL (SELECT ((($3::text[])[1] || '-01')::date + interval '1 month' + make_interval(days => l.due_day - 1))::date AS due_on WHERE m.company_id IS NOT NULL) d ON true
  )`;

export async function listCustomers(
  client: PoolClient,
  s: FirmScope,
  q: PracticeMonthListQuery,
  today: string,
): Promise<{ rows: CustomerDb[]; total: number; totals: PracticeMonthListResponse['totals'] }> {
  const params: unknown[] = [...reachOf(s), [q.period], today];
  let where = 'true';
  if (q.search) {
    params.push(`%${escapeLike(q.search)}%`);
    where = `name ILIKE $${params.length}`;
  }
  const sums = await client.query<PracticeMonthListResponse['totals']>(
    `${CUSTOMERS} SELECT count(*) FILTER (WHERE state = 'open')::int AS open, count(*) FILTER (WHERE state = 'late')::int AS late,
       count(*) FILTER (WHERE state = 'complete')::int AS complete, count(*) FILTER (WHERE state = 'off')::int AS off FROM customers WHERE ${where}`,
    params,
  );
  const totals = sums.rows[0]!;
  const total = q.state ? totals[q.state] : totals.open + totals.late + totals.complete + totals.off;
  if (q.state) {
    params.push(q.state);
    where += ` AND state = $${params.length}`;
  }
  const { rows } = await client.query<CustomerDb>(
    `${CUSTOMERS} SELECT company_id, name, due_on::text AS due_on, state, items FROM customers WHERE ${where}
      ORDER BY array_position(ARRAY['late', 'open', 'complete', 'off'], state), lower(name), company_id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, q.pageSize, (q.page - 1) * q.pageSize],
  );
  return { rows, total, totals };
}
