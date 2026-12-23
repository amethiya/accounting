import type { PoolClient } from 'pg';

/** T-4901 - read-only SQL that gives the tds module payable expenses. Company filter first; dates and numerics as text. */
export interface TdsDocumentRecord {
  id: string;
  number: string | null;
  date: string;
  party_id: string;
  amount: string;
}

export async function listTdsDocuments(client: PoolClient, companyId: string, filter: { from: string; to: string } | { id: string }): Promise<TdsDocumentRecord[]> {
  const byId = 'id' in filter;
  const { rows } = await client.query<TdsDocumentRecord>(
    `SELECT d.id, COALESCE(d.vendor_bill_number, d.number) AS number, d.date::text AS date, d.party_id, d.taxable_total::text AS amount
       FROM expenses d
      WHERE d.company_id = $1 AND d.status = 'posted' AND d.payment_mode = 'payable' AND d.party_id IS NOT NULL
        AND ${byId ? 'd.id = $2::uuid' : 'd.date BETWEEN $2::date AND $3::date'}
      ORDER BY d.date, d.id`,
    byId ? [companyId, filter.id] : [companyId, filter.from, filter.to],
  );
  return rows;
}
