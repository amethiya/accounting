import type { PoolClient } from 'pg';

/** `report_favourites` SQL (T-1701). Every statement carries an explicit company and user on top of forced RLS. */

export async function listFavourites(client: PoolClient, companyId: string, userId: string): Promise<string[]> {
  const { rows } = await client.query<{ report_key: string }>(
    `SELECT report_key FROM report_favourites WHERE company_id = $1 AND user_id = $2 ORDER BY created_at, report_key`,
    [companyId, userId],
  );
  return rows.map((r) => r.report_key);
}

/** Idempotent: a second call changes nothing and never duplicates. Returns whether a row was inserted. */
export async function addFavourite(client: PoolClient, companyId: string, userId: string, key: string): Promise<boolean> {
  const { rowCount } = await client.query(
    `INSERT INTO report_favourites (company_id, user_id, report_key) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [companyId, userId, key],
  );
  return (rowCount ?? 0) > 0;
}

/** Idempotent: deleting a key that is not favourited is not an error. */
export async function removeFavourite(client: PoolClient, companyId: string, userId: string, key: string): Promise<boolean> {
  const { rowCount } = await client.query(
    `DELETE FROM report_favourites WHERE company_id = $1 AND user_id = $2 AND report_key = $3`,
    [companyId, userId, key],
  );
  return (rowCount ?? 0) > 0;
}

/** Today in the company's calendar (Asia/Kolkata, as the other modules). */
export async function today(client: PoolClient): Promise<string> {
  const { rows } = await client.query<{ d: string }>(`SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date)::text AS d`);
  return rows[0]!.d;
}
