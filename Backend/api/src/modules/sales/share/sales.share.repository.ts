import type { InvoiceShareChannel } from '@books/shared';
import type { PoolClient } from 'pg';

/** M23: raw SQL for `sales_document_shares`. Every tenant-side statement filters `company_id` on top of forced RLS. */

export interface ShareRow {
  id: string;
  companyId: string;
  documentId: string;
  expiresAt: Date;
  createdBy: string;
}

const COLUMNS = `id, company_id AS "companyId", document_id AS "documentId", expires_at AS "expiresAt", created_by AS "createdBy"`;
const USABLE = 'revoked_at IS NULL AND expires_at > now()';

export async function insert(
  client: PoolClient,
  v: { companyId: string; documentId: string; channel: InvoiceShareChannel; tokenHash: string; ttlDays: number; createdBy: string },
): Promise<ShareRow> {
  const { rows } = await client.query<ShareRow>(
    `INSERT INTO sales_document_shares (company_id, document_id, channel, token_hash, expires_at, created_by)
     VALUES ($1, $2, $3, $4, now() + make_interval(days => $5), $6)
     RETURNING ${COLUMNS}`,
    [v.companyId, v.documentId, v.channel, v.tokenHash, v.ttlDays, v.createdBy],
  );
  return rows[0]!;
}

export async function summaryOf(client: PoolClient, companyId: string, documentId: string): Promise<{ activeLinks: number; lastViewedAt: Date | null }> {
  const { rows } = await client.query<{ activeLinks: number; lastViewedAt: Date | null }>(
    `SELECT count(*) FILTER (WHERE ${USABLE})::int AS "activeLinks", max(last_viewed_at) AS "lastViewedAt"
       FROM sales_document_shares WHERE company_id = $1 AND document_id = $2`,
    [companyId, documentId],
  );
  return rows[0]!;
}

/** Switches off every working link of the document; returns how many there were. */
export async function revokeAll(client: PoolClient, companyId: string, documentId: string, userId: string): Promise<number> {
  const { rowCount } = await client.query(
    `UPDATE sales_document_shares SET revoked_at = now(), revoked_by = $3 WHERE company_id = $1 AND document_id = $2 AND ${USABLE}`,
    [companyId, documentId, userId],
  );
  return rowCount ?? 0;
}

/** Invoice emails the company queued in the last hour, and the oldest of them. */
export async function emailUsage(client: PoolClient, companyId: string): Promise<{ count: number; oldest: Date | null }> {
  const { rows } = await client.query<{ count: number; oldest: Date | null }>(
    `SELECT count(*)::int AS count, min(created_at) AS oldest
       FROM sales_document_shares WHERE company_id = $1 AND channel = 'email' AND created_at > now() - interval '1 hour'`,
    [companyId],
  );
  return rows[0]!;
}

/** Public side: the working link behind a token hash. The one read without a company filter; it runs in a platform session. */
export async function findUsableByHash(client: PoolClient, tokenHash: string): Promise<ShareRow | null> {
  const { rows } = await client.query<ShareRow>(`SELECT ${COLUMNS} FROM sales_document_shares WHERE token_hash = $1 AND ${USABLE}`, [tokenHash]);
  return rows[0] ?? null;
}

export async function markViewed(client: PoolClient, companyId: string, id: string): Promise<void> {
  await client.query('UPDATE sales_document_shares SET view_count = view_count + 1, last_viewed_at = now() WHERE company_id = $1 AND id = $2', [companyId, id]);
}

export async function isUsable(client: PoolClient, companyId: string, id: string): Promise<boolean> {
  const { rowCount } = await client.query(`SELECT 1 FROM sales_document_shares WHERE company_id = $1 AND id = $2 AND ${USABLE}`, [companyId, id]);
  return (rowCount ?? 0) > 0;
}
