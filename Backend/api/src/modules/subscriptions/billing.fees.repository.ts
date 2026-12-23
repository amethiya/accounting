import type { PoolClient } from 'pg';

/**
 * M43: a partner's bills to its clients, seen from the partner's own ("house") company. Run with platform reach
 * (`asPlatform`), so every query names the house company; the partner is found from it, never from the request.
 */
export interface FeeRow {
  id: string;
  number: string;
  subject_name: string;
  plan_name: string;
  issued_on: string;
  period_start: string | null;
  period_end: string | null;
  subtotal: string;
  total: string;
  status: 'open' | 'paid' | 'void';
  company_id: string;
  invoiced: boolean;
  /** Null when there is none, or when it was made in the books of an earlier house company. */
  invoice_id: string | null;
  invoice_number: string | null;
  invoice_status: 'draft' | 'posted' | null;
  invoice_total: string | null;
}

/** The partner whose own company this is, or null. */
export async function partnerOfHouse(client: PoolClient, companyId: string): Promise<string | null> {
  const { rows } = await client.query<{ issuer_id: string }>(
    'SELECT b.issuer_id FROM billing_settings b JOIN companies c ON c.id = b.house_company_id AND c.partner_id = b.issuer_id WHERE b.house_company_id = $1',
    [companyId],
  );
  return rows[0]?.issuer_id ?? null;
}

/** A bill counts as invoiced while an invoice for it is not discarded or voided. */
const FROM = `
    FROM billing_invoices i
    JOIN subscriptions s ON s.id = i.subscription_id AND s.company_id IS NOT NULL
    LEFT JOIN LATERAL (
      SELECT f.company_id, d.id, d.number, d.status, d.grand_total
        FROM billing_fee_invoices f JOIN sales_documents d ON d.company_id = f.company_id AND d.id = f.sales_document_id
       WHERE f.billing_invoice_id = i.id AND d.status NOT IN ('discarded', 'voided') LIMIT 1) l ON true
   WHERE i.issuer_type = 'partner' AND i.issuer_id = $1`;

/** An unpaid `activation` bill is an offer: paid time has not begun, so there is nothing to invoice yet. */
const DUE = `(i.status <> 'void' AND (i.kind = 'period' OR i.status = 'paid'))`;

const SELECT = `
  SELECT i.id, i.number, i.subject_name, i.plan_name, i.issued_on::text, i.period_start::text, i.period_end::text, i.subtotal::text, i.total::text, i.status, s.company_id,
         l.id IS NOT NULL AS invoiced,
         CASE WHEN l.company_id = $2 THEN l.id END AS invoice_id, CASE WHEN l.company_id = $2 THEN l.number END AS invoice_number,
         CASE WHEN l.company_id = $2 THEN l.status::text END AS invoice_status, CASE WHEN l.company_id = $2 THEN l.grand_total::text END AS invoice_total`;

export async function list(client: PoolClient, partnerId: string, houseId: string, f: { waiting: boolean; page: number; pageSize: number }): Promise<{ rows: FeeRow[]; total: number }> {
  const where = f.waiting ? `AND l.id IS NULL AND ${DUE}` : 'AND l.company_id = $2';
  const { rows } = await client.query<FeeRow & { n: number }>(`${SELECT}, count(*) OVER ()::int AS n ${FROM} ${where} ORDER BY i.issued_on DESC, i.number DESC, i.id LIMIT $3 OFFSET $4`, [
    partnerId,
    houseId,
    f.pageSize,
    (f.page - 1) * f.pageSize,
  ]);
  return { rows, total: rows[0]?.n ?? 0 };
}

/** Locks the bills, so a second person asking for the same ones waits and then finds them invoiced. */
export async function lockBills(client: PoolClient, partnerId: string, houseId: string, ids: string[]): Promise<FeeRow[]> {
  await client.query("SELECT 1 FROM billing_invoices WHERE issuer_type = 'partner' AND issuer_id = $1 AND id = ANY($2::uuid[]) ORDER BY id FOR UPDATE", [partnerId, ids]);
  const { rows } = await client.query<FeeRow>(`${SELECT} ${FROM} AND i.id = ANY($3::uuid[]) AND ${DUE} ORDER BY i.issued_on, i.number`, [partnerId, houseId, ids]);
  return rows;
}

export interface ClientRow {
  id: string;
  name: string;
  legal_name: string | null;
  gstin: string | null;
  pan: string | null;
  state_code: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  pincode: string | null;
  /** The customer an earlier invoice for this client was made out to, in this house company. */
  last_customer_id: string | null;
}

export async function clients(client: PoolClient, houseId: string, companyIds: string[]): Promise<ClientRow[]> {
  const { rows } = await client.query<ClientRow>(
    `SELECT c.id, c.name, c.legal_name, c.gstin, c.pan, c.state_code, c.address_line1, c.address_line2, c.city, c.pincode,
            (SELECT d.customer_id FROM billing_fee_invoices f
               JOIN billing_invoices i ON i.id = f.billing_invoice_id
               JOIN subscriptions s ON s.id = i.subscription_id AND s.company_id = c.id
               JOIN sales_documents d ON d.company_id = f.company_id AND d.id = f.sales_document_id
              WHERE f.company_id = $1 ORDER BY f.created_at DESC LIMIT 1) AS last_customer_id
       FROM companies c WHERE c.id = ANY($2::uuid[])`,
    [houseId, companyIds],
  );
  return rows;
}

/** Written by the house company's own session: its row policy checks the company. */
export async function insertLink(client: PoolClient, link: { billId: string; companyId: string; documentId: string; userId: string }): Promise<void> {
  await client.query('INSERT INTO billing_fee_invoices (billing_invoice_id, company_id, sales_document_id, created_by) VALUES ($1, $2, $3, $4)', [link.billId, link.companyId, link.documentId, link.userId]);
}
