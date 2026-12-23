import type { FirmFeeFrequency } from '@books/shared';
import type { PoolClient } from 'pg';

/**
 * T-5802 - SQL only. Every read here runs with platform reach (`asPlatform`), because it joins the firm's rows to the
 * invoices in its own company's books. So every statement names the firm, and the service has already checked the person.
 */

export interface FeeRow {
  companyId: string;
  name: string;
  amount: string | null;
  frequency: FirmFeeFrequency | null;
  startMonth: string | null;
  endMonth: string | null;
  description: string | null;
  version: number | null;
}

const FEE_COLUMNS = `f.amount::text AS amount, f.frequency, to_char(f.start_month, 'YYYY-MM') AS "startMonth", to_char(f.end_month, 'YYYY-MM') AS "endMonth", f.description, f.version`;

/** Every active client with its fee, if it has one. */
export async function listClients(client: PoolClient, firmId: string): Promise<FeeRow[]> {
  const { rows } = await client.query<FeeRow>(
    `SELECT c.id AS "companyId", c.name, ${FEE_COLUMNS}
       FROM ca_firm_clients e
       JOIN companies c ON c.id = e.company_id
       LEFT JOIN firm_client_fees f ON f.ca_firm_id = e.ca_firm_id AND f.company_id = e.company_id AND f.deleted_at IS NULL
      WHERE e.ca_firm_id = $1 AND e.status = 'active'
      ORDER BY lower(c.name), c.id`,
    [firmId],
  );
  return rows;
}

/** Locks the fees, so a second person billing the same clients waits and then finds them billed. */
export async function lockFees(client: PoolClient, firmId: string, companyIds: string[]): Promise<void> {
  await client.query('SELECT 1 FROM firm_client_fees WHERE ca_firm_id = $1 AND company_id = ANY($2::uuid[]) AND deleted_at IS NULL ORDER BY company_id FOR UPDATE', [firmId, companyIds]);
}

export interface BillRow {
  clientId: string;
  from: string;
  to: string;
  companyId: string;
  documentId: string;
  number: string | null;
  status: 'draft' | 'posted';
  total: string;
}

/** Invoices that still stand (not discarded or voided) for periods ending on or after `since`. */
export async function listBills(client: PoolClient, firmId: string, since: string): Promise<BillRow[]> {
  const { rows } = await client.query<BillRow>(
    `SELECT b.client_company_id AS "clientId", b.period_from::text AS "from", b.period_to::text AS "to", b.company_id AS "companyId",
            d.id AS "documentId", d.number, d.status::text AS status, d.grand_total::text AS total
       FROM firm_fee_bills b JOIN sales_documents d ON d.company_id = b.company_id AND d.id = b.sales_document_id
      WHERE b.ca_firm_id = $1 AND b.period_to >= $2::date AND d.status NOT IN ('discarded', 'voided')
      ORDER BY b.period_from, b.id`,
    [firmId, since],
  );
  return rows;
}

export interface SettingsRow {
  companyId: string;
  companyName: string;
  itemId: string;
  itemName: string;
  usable: boolean;
  version: number;
}

export async function findSettings(client: PoolClient, firmId: string): Promise<SettingsRow | null> {
  const { rows } = await client.query<SettingsRow>(
    `SELECT s.company_id AS "companyId", c.name AS "companyName", s.item_id AS "itemId", i.name AS "itemName", s.version,
            (e.status = 'active' AND i.status = 'active' AND i.item_type = 'service') AS usable
       FROM firm_fee_settings s
       JOIN companies c ON c.id = s.company_id
       JOIN items i ON i.id = s.item_id
       JOIN ca_firm_clients e ON e.ca_firm_id = s.ca_firm_id AND e.company_id = s.company_id
      WHERE s.ca_firm_id = $1`,
    [firmId],
  );
  return rows[0] ?? null;
}

/** False when the row changed since `version` was read (0 = there was none). */
export async function saveSettings(client: PoolClient, firmId: string, s: { companyId: string; itemId: string; version: number; userId: string }): Promise<boolean> {
  const { rowCount } =
    s.version === 0
      ? await client.query('INSERT INTO firm_fee_settings (ca_firm_id, company_id, item_id, updated_by) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [firmId, s.companyId, s.itemId, s.userId])
      : await client.query('UPDATE firm_fee_settings SET company_id = $2, item_id = $3, updated_by = $4, updated_at = now(), version = version + 1 WHERE ca_firm_id = $1 AND version = $5', [
          firmId,
          s.companyId,
          s.itemId,
          s.userId,
          s.version,
        ]);
  return rowCount === 1;
}

export interface FeeValues {
  amount: string;
  frequency: FirmFeeFrequency;
  startMonth: string;
  endMonth: string | null;
  description: string | null;
}

/** False when the client's fee changed since `version` was read (0 = it had none). */
export async function saveFee(client: PoolClient, firmId: string, companyId: string, version: number, v: FeeValues, userId: string): Promise<boolean> {
  const values = [firmId, companyId, v.amount, v.frequency, `${v.startMonth}-01`, v.endMonth ? `${v.endMonth}-01` : null, v.description, userId];
  const { rowCount } =
    version === 0
      ? await client.query(
          `INSERT INTO firm_client_fees (ca_firm_id, company_id, amount, frequency, start_month, end_month, description, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (ca_firm_id, company_id) WHERE deleted_at IS NULL DO NOTHING`,
          values,
        )
      : await client.query(
          `UPDATE firm_client_fees SET amount = $3, frequency = $4, start_month = $5, end_month = $6, description = $7, updated_by = $8, updated_at = now(), version = version + 1
            WHERE ca_firm_id = $1 AND company_id = $2 AND deleted_at IS NULL AND version = $9`,
          [...values, version],
        );
  return rowCount === 1;
}

export async function removeFee(client: PoolClient, firmId: string, companyId: string, version: number, userId: string): Promise<boolean> {
  const { rowCount } = await client.query(
    'UPDATE firm_client_fees SET deleted_at = now(), updated_by = $4, updated_at = now(), version = version + 1 WHERE ca_firm_id = $1 AND company_id = $2 AND deleted_at IS NULL AND version = $3',
    [firmId, companyId, version, userId],
  );
  return rowCount === 1;
}

/** The customer the last fee invoice for each client was made out to, in this company's books. */
export async function lastCustomers(client: PoolClient, firmId: string, houseId: string, clientIds: string[]): Promise<Map<string, string>> {
  const { rows } = await client.query<{ client_company_id: string; customer_id: string }>(
    `SELECT DISTINCT ON (b.client_company_id) b.client_company_id, d.customer_id
       FROM firm_fee_bills b JOIN sales_documents d ON d.company_id = b.company_id AND d.id = b.sales_document_id
      WHERE b.ca_firm_id = $1 AND b.company_id = $2 AND b.client_company_id = ANY($3::uuid[])
      ORDER BY b.client_company_id, b.created_at DESC`,
    [firmId, houseId, clientIds],
  );
  return new Map(rows.map((r) => [r.client_company_id, r.customer_id]));
}

/** Written by the firm's own company's session: the row policy checks the company. */
export async function insertBill(
  client: PoolClient,
  b: { firmId: string; clientId: string; from: string; to: string; amount: string; companyId: string; documentId: string; userId: string },
): Promise<void> {
  await client.query(
    'INSERT INTO firm_fee_bills (ca_firm_id, client_company_id, period_from, period_to, amount, company_id, sales_document_id, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
    [b.firmId, b.clientId, b.from, b.to, b.amount, b.companyId, b.documentId, b.userId],
  );
}
