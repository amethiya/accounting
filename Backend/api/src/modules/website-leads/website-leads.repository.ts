import type { WebsiteLeadAudience, WebsiteLeadCreate, WebsiteLeadStatus } from '@books/shared';
import type { PoolClient } from 'pg';

/** T-5002: SQL for `website_leads` (migration 0067). Reads and changes need a platform-scope session (RLS). */
export interface LeadRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  organisation: string | null;
  audience: WebsiteLeadAudience;
  message: string | null;
  referralCode: string | null;
  locale: string;
  status: WebsiteLeadStatus;
  createdAt: Date;
  updatedAt: Date;
  deleteAfter: Date;
}

const columns = (monthsParam: string) => `id, name, email, phone, organisation, audience, message, locale, status, referral_code AS "referralCode",
  created_at AS "createdAt", updated_at AS "updatedAt", created_at + make_interval(months => ${monthsParam}) AS "deleteAfter"`;

/** No RETURNING: the public session may insert a row but never read one. */
export async function insert(client: PoolClient, id: string, lead: WebsiteLeadCreate): Promise<void> {
  await client.query(
    `INSERT INTO website_leads (id, name, email, phone, organisation, audience, message, locale, consent_version, referral_code)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [id, lead.name, lead.email, lead.phone ?? null, lead.organisation ?? null, lead.audience, lead.message ?? null, lead.locale, lead.consentVersion, lead.referralCode ?? null],
  );
}

export interface ListFilter {
  status: WebsiteLeadStatus | undefined;
  search: string | undefined;
  limit: number;
  offset: number;
}

export async function list(client: PoolClient, filter: ListFilter, retentionMonths: number): Promise<{ rows: LeadRow[]; total: number }> {
  const where: string[] = [];
  const args: unknown[] = [];
  if (filter.status) {
    args.push(filter.status);
    where.push(`status = $${args.length}`);
  }
  if (filter.search) {
    args.push(`%${filter.search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    where.push(`(name ILIKE $${args.length} OR email ILIKE $${args.length} OR organisation ILIKE $${args.length})`);
  }
  const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const count = await client.query<{ n: string }>(`SELECT count(*) AS n FROM website_leads ${clause}`, args);
  const { rows } = await client.query<LeadRow>(
    `SELECT ${columns(`$${args.length + 1}`)} FROM website_leads ${clause}
     ORDER BY created_at DESC, id LIMIT $${args.length + 2} OFFSET $${args.length + 3}`,
    [...args, retentionMonths, filter.limit, filter.offset],
  );
  return { rows, total: Number(count.rows[0]?.n ?? 0) };
}

export async function lockStatus(client: PoolClient, id: string): Promise<WebsiteLeadStatus | null> {
  const { rows } = await client.query<{ status: WebsiteLeadStatus }>('SELECT status FROM website_leads WHERE id = $1 FOR UPDATE', [id]);
  return rows[0]?.status ?? null;
}

export async function updateStatus(client: PoolClient, id: string, status: WebsiteLeadStatus, userId: string, retentionMonths: number): Promise<LeadRow | null> {
  const { rows } = await client.query<LeadRow>(
    `UPDATE website_leads SET status = $2, updated_by = $3, updated_at = now() WHERE id = $1 RETURNING ${columns('$4')}`,
    [id, status, userId, retentionMonths],
  );
  return rows[0] ?? null;
}

export async function remove(client: PoolClient, id: string): Promise<boolean> {
  const { rowCount } = await client.query('DELETE FROM website_leads WHERE id = $1', [id]);
  return (rowCount ?? 0) > 0;
}

export async function removeExpired(client: PoolClient, retentionMonths: number): Promise<number> {
  const { rowCount } = await client.query('DELETE FROM website_leads WHERE created_at < now() - make_interval(months => $1)', [retentionMonths]);
  return rowCount ?? 0;
}
