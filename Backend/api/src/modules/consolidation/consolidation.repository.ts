import type { PoolClient } from 'pg';

/** M25 - SQL for a person's company groups. RLS limits every table to the groups of `app.user_id`; the owner is bound as well. */
export interface GroupRow {
  id: string;
  name: string;
  version: number;
  companyIds: string[];
}

export interface AdjustmentLineRow {
  accountKey: string;
  debit: string;
  credit: string;
}

export interface AdjustmentRow {
  id: string;
  date: string;
  description: string;
  lines: AdjustmentLineRow[];
}

const GROUP_SQL = `SELECT g.id, g.name, g.version,
    ARRAY(SELECT m.company_id::text FROM company_group_members m WHERE m.group_id = g.id ORDER BY m.position) AS "companyIds"
  FROM company_groups g WHERE g.owner_user_id = $1`;

export async function listGroups(client: PoolClient, userId: string): Promise<GroupRow[]> {
  const { rows } = await client.query<GroupRow>(`${GROUP_SQL} ORDER BY lower(g.name)`, [userId]);
  return rows;
}

export async function findGroup(client: PoolClient, userId: string, id: string, lock = false): Promise<GroupRow | null> {
  const { rows } = await client.query<GroupRow>(`${GROUP_SQL} AND g.id = $2 ${lock ? 'FOR UPDATE OF g' : ''}`, [userId, id]);
  return rows[0] ?? null;
}

export async function insertGroup(client: PoolClient, userId: string, name: string): Promise<string> {
  const { rows } = await client.query<{ id: string }>('INSERT INTO company_groups (owner_user_id, name) VALUES ($1, $2) RETURNING id', [userId, name]);
  return rows[0]!.id;
}

export async function renameGroup(client: PoolClient, userId: string, id: string, name: string): Promise<void> {
  await client.query('UPDATE company_groups SET name = $3, version = version + 1, updated_at = now() WHERE owner_user_id = $1 AND id = $2', [userId, id, name]);
}

export async function replaceMembers(client: PoolClient, groupId: string, companyIds: string[]): Promise<void> {
  await client.query('DELETE FROM company_group_members WHERE group_id = $1', [groupId]);
  await client.query(
    'INSERT INTO company_group_members (group_id, company_id, position) SELECT $1, c.id, c.n FROM unnest($2::uuid[]) WITH ORDINALITY AS c(id, n)',
    [groupId, companyIds],
  );
}

export async function deleteGroup(client: PoolClient, userId: string, id: string): Promise<void> {
  await client.query('DELETE FROM company_groups WHERE owner_user_id = $1 AND id = $2', [userId, id]);
}

export async function listAdjustments(client: PoolClient, groupId: string, range?: { from: string; to: string }): Promise<AdjustmentRow[]> {
  const { rows } = await client.query<AdjustmentRow>(
    `SELECT a.id, a.entry_date::text AS date, a.description,
            (SELECT json_agg(json_build_object('accountKey', l.account_key, 'debit', l.debit::text, 'credit', l.credit::text) ORDER BY l.line_no)
               FROM company_group_adjustment_lines l WHERE l.adjustment_id = a.id) AS lines
       FROM company_group_adjustments a
      WHERE a.group_id = $1 AND ($2::date IS NULL OR a.entry_date BETWEEN $2::date AND $3::date)
      ORDER BY a.entry_date DESC, a.created_at DESC`,
    [groupId, range?.from ?? null, range?.to ?? null],
  );
  return rows;
}

export async function insertAdjustment(client: PoolClient, groupId: string, a: Omit<AdjustmentRow, 'id'>): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    'INSERT INTO company_group_adjustments (group_id, entry_date, description) VALUES ($1, $2, $3) RETURNING id',
    [groupId, a.date, a.description],
  );
  const id = rows[0]!.id;
  await client.query(
    `INSERT INTO company_group_adjustment_lines (adjustment_id, line_no, account_key, debit, credit)
     SELECT $1, l.n, l.key, l.debit, l.credit FROM unnest($2::text[], $3::numeric[], $4::numeric[]) WITH ORDINALITY AS l(key, debit, credit, n)`,
    [id, a.lines.map((l) => l.accountKey), a.lines.map((l) => l.debit), a.lines.map((l) => l.credit)],
  );
  return id;
}

export async function deleteAdjustment(client: PoolClient, groupId: string, id: string): Promise<boolean> {
  const { rowCount } = await client.query('DELETE FROM company_group_adjustments WHERE group_id = $1 AND id = $2', [groupId, id]);
  return (rowCount ?? 0) > 0;
}
