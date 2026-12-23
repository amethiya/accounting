import type { PoolClient } from 'pg';

/** T-4901 - read-only SQL that gives the tds module the purchase bills. Company filter first; dates and numerics as text. */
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
    `SELECT d.id, COALESCE(d.supplier_bill_number, d.number) AS number, d.date::text AS date, d.supplier_id AS party_id,
            (d.taxable_total - COALESCE((SELECT SUM(n.taxable_total) FROM purchase_documents n
               WHERE n.company_id = d.company_id AND n.original_bill_id = d.id AND n.doc_type = 'debit_note' AND n.status = 'posted'), 0))::text AS amount
       FROM purchase_documents d
      WHERE d.company_id = $1 AND d.doc_type = 'purchase_bill' AND d.status = 'posted'
        AND ${byId ? 'd.id = $2::uuid' : 'd.date BETWEEN $2::date AND $3::date'}
      ORDER BY d.date, d.id`,
    byId ? [companyId, filter.id] : [companyId, filter.from, filter.to],
  );
  return rows;
}
