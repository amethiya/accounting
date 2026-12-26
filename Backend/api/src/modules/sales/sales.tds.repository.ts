import type { PoolClient } from 'pg';

/** T-4901 - read-only SQL that gives the tds module sales invoices. Company filter first; dates and numerics as text. */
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
    `SELECT d.id, d.number, d.date::text AS date, d.customer_id AS party_id,
            (d.grand_total - d.tcs_amount - COALESCE((SELECT SUM(n.grand_total) FROM sales_documents n
               WHERE n.company_id = d.company_id AND n.original_invoice_id = d.id AND n.doc_type = 'credit_note' AND n.status = 'posted'), 0))::text AS amount
       FROM sales_documents d
      WHERE d.company_id = $1 AND d.doc_type = 'sales_invoice' AND d.status = 'posted'
        AND ${byId ? 'd.id = $2::uuid' : 'd.date BETWEEN $2::date AND $3::date'}
      ORDER BY d.date, d.id`,
    byId ? [companyId, filter.id] : [companyId, filter.from, filter.to],
  );
  return rows;
}

/** T-5502: the value before GST of posted invoices, to work out what tax a customer may have held back. */
export async function listTaxableTotals(client: PoolClient, companyId: string, ids: string[]): Promise<Array<{ id: string; taxable: string }>> {
  const { rows } = await client.query<{ id: string; taxable: string }>(
    `SELECT id, taxable_total::text AS taxable FROM sales_documents WHERE company_id = $1 AND id = ANY($2::uuid[]) AND doc_type = 'sales_invoice' AND status = 'posted'`,
    [companyId, ids],
  );
  return rows;
}
