import type { GstConnectProvider, GstConnectSettingsBody } from '@books/shared';
import type { PoolClient } from 'pg';

export interface ConnectionRow {
  version: number;
  on: boolean;
  provider: GstConnectProvider;
  baseUrl: string | null;
  isLive: boolean;
  keyEncrypted: string | null;
  keyEnding: string | null;
  testedAt: Date | null;
  testOk: boolean | null;
}

export async function connection(client: PoolClient, lock = false): Promise<ConnectionRow> {
  const { rows } = await client.query<ConnectionRow>(
    `SELECT version, is_on AS "on", provider, base_url AS "baseUrl", is_live AS "isLive", key_encrypted AS "keyEncrypted", key_ending AS "keyEnding", tested_at AS "testedAt", test_ok AS "testOk"
       FROM gst_connection WHERE id = 1${lock ? ' FOR UPDATE' : ''}`,
  );
  const [row] = rows;
  if (!row) throw new Error('The GST connection row is missing.');
  return row;
}

export async function saveConnection(client: PoolClient, b: GstConnectSettingsBody, keep: { on: boolean; key: boolean }, userId: string): Promise<void> {
  await client.query(
    `UPDATE gst_connection SET provider = $1, base_url = $2, is_live = $3, is_on = is_on AND $4, key_encrypted = CASE WHEN $5 THEN key_encrypted END, key_ending = CASE WHEN $5 THEN key_ending END,
            tested_at = NULL, test_ok = NULL, version = version + 1, updated_by = $6, updated_at = now() WHERE id = 1`,
    [b.provider, b.baseUrl, b.isLive, keep.on, keep.key, userId],
  );
}
export async function saveKey(client: PoolClient, sealed: string | null, ending: string | null, userId: string): Promise<void> {
  await client.query(
    `UPDATE gst_connection SET key_encrypted = $1, key_ending = $2, is_on = is_on AND ($1::text IS NOT NULL OR provider = 'sample'), tested_at = NULL, test_ok = NULL, version = version + 1, updated_by = $3, updated_at = now() WHERE id = 1`,
    [sealed, ending, userId],
  );
}
export async function setOn(client: PoolClient, on: boolean, userId: string): Promise<void> {
  await client.query('UPDATE gst_connection SET is_on = $1, version = version + 1, updated_by = $2, updated_at = now() WHERE id = 1', [on, userId]);
}
export async function saveTest(client: PoolClient, version: number, ok: boolean): Promise<void> {
  await client.query('UPDATE gst_connection SET tested_at = now(), test_ok = $2 WHERE id = 1 AND version = $1', [version, ok]);
}
export async function countCompanies(client: PoolClient): Promise<number> {
  const { rows } = await client.query<{ n: number }>('SELECT count(*)::int AS n FROM gst_connection_companies WHERE is_on');
  return rows[0]!.n;
}

export async function companyOn(client: PoolClient, companyId: string): Promise<boolean> {
  const { rows } = await client.query<{ on: boolean }>('SELECT is_on AS "on" FROM gst_connection_companies WHERE company_id = $1', [companyId]);
  return rows[0]?.on ?? false;
}
export async function setCompanyOn(client: PoolClient, companyId: string, on: boolean, userId: string): Promise<void> {
  await client.query(
    `INSERT INTO gst_connection_companies (company_id, is_on, updated_by) VALUES ($1, $2, $3)
     ON CONFLICT (company_id) DO UPDATE SET is_on = EXCLUDED.is_on, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [companyId, on, userId],
  );
}
