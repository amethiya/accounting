import type { SetTdsHeldProofBody } from '@books/shared';
import type { PoolClient } from 'pg';

/** SQL for tax customers held back (T-5502). Company filter on every statement; dates and numerics as text. */

export interface HeldRow {
  id: string;
  partyId: string;
  partyName: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  heldOn: string;
  tax: string;
  note: string | null;
  voucherId: string;
  customerTan: string | null;
  certificateNumber: string | null;
  certificateDate: string | null;
  inTaxStatement: boolean;
}

export interface HeldFilter {
  id?: string;
  clientRef?: string;
  voucherId?: string;
  invoiceIds?: string[];
  range?: { from: string; to: string };
}

export async function list(client: PoolClient, companyId: string, f: HeldFilter): Promise<HeldRow[]> {
  const { rows } = await client.query<HeldRow>(
    `SELECT id, party_id AS "partyId", party_name AS "partyName", invoice_id AS "invoiceId", invoice_number AS "invoiceNumber", held_on::text AS "heldOn",
            tax_amount::text AS tax, note, voucher_id AS "voucherId", customer_tan AS "customerTan", certificate_number AS "certificateNumber",
            certificate_date::text AS "certificateDate", in_tax_statement AS "inTaxStatement"
       FROM tds_held_back
      WHERE company_id = $1 AND ($2::uuid IS NULL OR id = $2) AND ($3::uuid IS NULL OR client_ref = $3) AND ($4::uuid IS NULL OR voucher_id = $4)
        AND ($5::uuid[] IS NULL OR invoice_id = ANY($5)) AND ($6::date IS NULL OR held_on BETWEEN $6 AND $7::date)
      ORDER BY held_on DESC, created_at DESC, id`,
    [companyId, f.id ?? null, f.clientRef ?? null, f.voucherId ?? null, f.invoiceIds ?? null, f.range?.from ?? null, f.range?.to ?? null],
  );
  return rows;
}

export interface NewHeld {
  id: string;
  partyId: string;
  partyName: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  heldOn: string;
  tax: string;
  note: string | null;
  voucherId: string;
  clientRef: string;
}

export async function insert(client: PoolClient, companyId: string, userId: string, h: NewHeld): Promise<void> {
  await client.query(
    `INSERT INTO tds_held_back (id, company_id, party_id, party_name, invoice_id, invoice_number, held_on, tax_amount, note, voucher_id, client_ref, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [h.id, companyId, h.partyId, h.partyName, h.invoiceId, h.invoiceNumber, h.heldOn, h.tax, h.note, h.voucherId, h.clientRef, userId],
  );
}

export async function setProof(client: PoolClient, companyId: string, userId: string, id: string, p: SetTdsHeldProofBody): Promise<void> {
  await client.query(
    `UPDATE tds_held_back SET customer_tan = $3, certificate_number = $4, certificate_date = $5, in_tax_statement = $6, updated_by = $7, updated_at = now()
      WHERE company_id = $1 AND id = $2`,
    [companyId, id, p.customerTan, p.certificateNumber, p.certificateDate, p.inTaxStatement, userId],
  );
}
