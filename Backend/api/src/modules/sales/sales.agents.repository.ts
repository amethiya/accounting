import type { AgentBody, AgentListQuery, AgentView } from '@books/shared';
import type { PoolClient } from 'pg';

/** Data access for `sales_agents`. Every query filters `company_id` on top of forced RLS. */

const COLS = `a.id, a.name, a.phone, a.email, trim_scale(a.commission_percent)::text AS "commissionPercent", a.notes, a.status, a.version`;

export type AgentRow = Omit<AgentView, 'invoiceCount'>;

export async function listAgents(client: PoolClient, companyId: string, q: AgentListQuery): Promise<AgentView[]> {
  const like = q.search ? `%${q.search.replace(/[\\%_]/g, '\\$&')}%` : null;
  const { rows } = await client.query<AgentView>(
    `SELECT ${COLS},
            (SELECT count(*)::int FROM sales_documents d
              WHERE d.company_id = a.company_id AND d.agent_id = a.id AND d.doc_type = 'sales_invoice' AND d.status = 'posted') AS "invoiceCount"
       FROM sales_agents a
      WHERE a.company_id = $1 AND ($2::text IS NULL OR a.status = $2) AND ($3::text IS NULL OR a.name ILIKE $3 OR a.phone ILIKE $3)
      ORDER BY a.status, lower(a.name), a.id`,
    [companyId, q.status ?? null, like],
  );
  return rows;
}

export async function findAgent(client: PoolClient, companyId: string, id: string, forUpdate = false): Promise<AgentRow | null> {
  const { rows } = await client.query<AgentRow>(`SELECT ${COLS} FROM sales_agents a WHERE a.company_id = $1 AND a.id = $2${forUpdate ? ' FOR UPDATE' : ''}`, [companyId, id]);
  return rows[0] ?? null;
}

export async function insertAgent(client: PoolClient, companyId: string, userId: string, b: AgentBody): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO sales_agents (company_id, name, phone, email, commission_percent, notes, status, created_by)
     VALUES ($1, $2, $3, $4, $5::numeric, $6, $7, $8) RETURNING id`,
    [companyId, b.name, b.phone, b.email, b.commissionPercent, b.notes, b.status, userId],
  );
  return rows[0]!.id;
}

export async function updateAgent(client: PoolClient, companyId: string, userId: string, id: string, b: AgentBody): Promise<void> {
  await client.query(
    `UPDATE sales_agents SET name = $3, phone = $4, email = $5, commission_percent = $6::numeric, notes = $7, status = $8,
            version = version + 1, updated_by = $9, updated_at = now()
      WHERE company_id = $1 AND id = $2`,
    [companyId, id, b.name, b.phone, b.email, b.commissionPercent, b.notes, b.status, userId],
  );
}
