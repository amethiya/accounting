import type { CreditedSoFar } from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';

/**
 * T-1305 data access for credit-note arithmetic: plain SQL through the caller's client, every
 * statement filtering `company_id` on top of forced RLS (HANDOFF section 9.8). No business logic.
 */

const ZERO_CREDITED: CreditedSoFar = { quantity: '0', taxable: '0.00', cgst: '0.00', sgst: '0.00', igst: '0.00', cess: '0.00' };

/**
 * Per invoice line: what live credit notes (not discarded, not voided; drafts count so two drafts
 * cannot both take the same value) already took. `quantity` counts returns only (value lines
 * have no quantity); the money columns count every live credit note (T-1305 D3).
 * `excludeDocumentId` leaves out the credit note being computed or checked.
 */
export async function creditedByInvoiceLine(
  client: PoolClient,
  companyId: string,
  invoiceLineIds: string[],
  excludeDocumentId?: string,
): Promise<Map<string, CreditedSoFar>> {
  const out = new Map<string, CreditedSoFar>();
  if (invoiceLineIds.length === 0) return out;
  const { rows } = await client.query<{ source_line_id: string; q: string; t: string; cgst: string; sgst: string; igst: string; cess: string }>(
    `SELECT c.source_line_id,
            COALESCE(sum(c.quantity), 0)::text AS q,
            COALESCE(sum(c.taxable_amount), 0)::text AS t,
            COALESCE(sum(c.cgst_amount), 0)::text AS cgst,
            COALESCE(sum(c.sgst_amount), 0)::text AS sgst,
            COALESCE(sum(c.igst_amount), 0)::text AS igst,
            COALESCE(sum(c.cess_amount), 0)::text AS cess
       FROM sales_document_lines c
       JOIN sales_documents d ON d.company_id = c.company_id AND d.id = c.document_id
      WHERE c.company_id = $1 AND c.source_line_id = ANY($2::uuid[])
        AND d.doc_type = 'credit_note' AND d.status NOT IN ('discarded', 'voided')
        AND ($3::uuid IS NULL OR d.id <> $3::uuid)
      GROUP BY c.source_line_id`,
    [companyId, invoiceLineIds, excludeDocumentId ?? null],
  );
  for (const r of rows) out.set(r.source_line_id, { quantity: r.q, taxable: r.t, cgst: r.cgst, sgst: r.sgst, igst: r.igst, cess: r.cess });
  return out;
}

export const creditedOf = (map: Map<string, CreditedSoFar>, lineId: string): CreditedSoFar => map.get(lineId) ?? ZERO_CREDITED;

/** Adds a computed credit line to a running "credited so far" (several lines of one note may take from one invoice line). */
export function addCredited(
  base: CreditedSoFar,
  take: { quantity: string | null; taxable: string; cgst: string; sgst: string; igst: string; cess: string },
): CreditedSoFar {
  return {
    quantity: new Decimal(base.quantity).plus(take.quantity ?? 0).toFixed(4),
    taxable: new Decimal(base.taxable).plus(take.taxable).toFixed(2),
    cgst: new Decimal(base.cgst).plus(take.cgst).toFixed(2),
    sgst: new Decimal(base.sgst).plus(take.sgst).toFixed(2),
    igst: new Decimal(base.igst).plus(take.igst).toFixed(2),
    cess: new Decimal(base.cess).plus(take.cess).toFixed(2),
  };
}

/** Line number of each given source line (for the review snapshot's "invoice line" column). */
export async function lineNumbers(client: PoolClient, companyId: string, lineIds: string[]): Promise<Map<string, number>> {
  if (lineIds.length === 0) return new Map();
  const { rows } = await client.query<{ id: string; line_no: number }>(
    `SELECT id, line_no FROM sales_document_lines WHERE company_id = $1 AND id = ANY($2::uuid[])`,
    [companyId, lineIds],
  );
  return new Map(rows.map((r) => [r.id, r.line_no]));
}

/** For invoice lines taken from a delivery challan: the challan line's godown (the goods left from there, T-1305 D4). */
export async function challanGodowns(client: PoolClient, companyId: string, invoiceLineIds: string[]): Promise<Map<string, string>> {
  if (invoiceLineIds.length === 0) return new Map();
  const { rows } = await client.query<{ id: string; godown_id: string }>(
    `SELECT l.id, s.godown_id
       FROM sales_document_lines l
       JOIN sales_document_lines s ON s.company_id = l.company_id AND s.id = l.source_line_id
       JOIN sales_documents sd ON sd.company_id = s.company_id AND sd.id = s.document_id
      WHERE l.company_id = $1 AND l.id = ANY($2::uuid[]) AND sd.doc_type = 'delivery_challan' AND s.godown_id IS NOT NULL`,
    [companyId, invoiceLineIds],
  );
  return new Map(rows.map((r) => [r.id, r.godown_id]));
}
