import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';

/**
 * T-1404: data access for purchase orders: the issue stamp, close and reopen stamps, the count of
 * live bills that take lines from an order, derived statuses and conversion candidates. Data
 * access only; every rule is in `purchase.orders.service.ts` and `purchase.conversions.service.ts`.
 * Every query filters `company_id`. Quantities stay decimal strings or `Decimal` (HANDOFF section
 * 9.7). "Live" means a document that is not discarded or voided (drafts count, as in
 * `purchase.links.ts`).
 */

/** Issue stamps (draft to issued). Returns the new version. */
export async function markIssued(
  client: PoolClient,
  companyId: string,
  id: string,
  stamp: { number: string; seriesKey: string; seriesSeq: number; financialYearId: string; issuedBy: string; approvedBy: string; updatedBy: string },
): Promise<number> {
  const { rows } = await client.query<{ version: number }>(
    `UPDATE purchase_documents
        SET status = 'issued', number = $3, series_key = $4, series_seq = $5, financial_year_id = $6,
            issued_by = $7, issued_at = now(), approved_by = $8, version = version + 1, updated_by = $9, updated_at = now()
      WHERE company_id = $1 AND id = $2 AND doc_type = 'purchase_order' AND status = 'draft' RETURNING version`,
    [companyId, id, stamp.number, stamp.seriesKey, stamp.seriesSeq, stamp.financialYearId, stamp.issuedBy, stamp.approvedBy, stamp.updatedBy],
  );
  if (!rows[0]) throw new Error(`purchase order ${id} could not be issued: it is not a draft.`);
  return rows[0].version;
}

export async function setClosed(client: PoolClient, companyId: string, id: string, userId: string, reason: string | null): Promise<number> {
  const { rows } = await client.query<{ version: number }>(
    `UPDATE purchase_documents SET closed_at = now(), closed_by = $3, close_reason = $4, version = version + 1, updated_by = $3, updated_at = now()
      WHERE company_id = $1 AND id = $2 AND doc_type = 'purchase_order' AND status = 'issued' AND closed_at IS NULL RETURNING version`,
    [companyId, id, userId, reason],
  );
  if (!rows[0]) throw new Error(`purchase order ${id} could not be closed.`);
  return rows[0].version;
}

export async function setReopened(client: PoolClient, companyId: string, id: string, userId: string): Promise<number> {
  const { rows } = await client.query<{ version: number }>(
    `UPDATE purchase_documents SET closed_at = NULL, closed_by = NULL, close_reason = NULL, version = version + 1, updated_by = $3, updated_at = now()
      WHERE company_id = $1 AND id = $2 AND doc_type = 'purchase_order' AND status = 'issued' AND closed_at IS NOT NULL RETURNING version`,
    [companyId, id, userId],
  );
  if (!rows[0]) throw new Error(`purchase order ${id} could not be reopened.`);
  return rows[0].version;
}

/** Numbers of the live bills that take lines from this order (a bill counts once; null = still a draft). */
export async function listLiveBillNumbers(client: PoolClient, companyId: string, orderId: string): Promise<Array<string | null>> {
  const { rows } = await client.query<{ number: string | null }>(
    `SELECT d.number, min(d.created_at) AS c
       FROM purchase_document_lines l
       JOIN purchase_documents d ON d.company_id = l.company_id AND d.id = l.document_id
      WHERE l.company_id = $1 AND l.source_document_id = $2 AND d.doc_type = 'purchase_bill' AND d.status NOT IN ('discarded', 'voided')
      GROUP BY d.id, d.number ORDER BY c, d.id`,
    [companyId, orderId],
  );
  return rows.map((r) => r.number);
}

// ------------------------------------------------------------ derived statuses

/**
 * D4: the derived status of issued purchase orders (`open`, `partial`, `billed`, `closed`),
 * computed in the read and never stored. `ids = null` covers every order in the company.
 * Orders that are not issued (draft, voided, discarded) have no derived status.
 */
export async function derivedStatuses(client: PoolClient, companyId: string, ids: string[] | null): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (ids !== null && ids.length === 0) return out;
  const { rows } = await client.query<{ id: string; closed: boolean; line_count: string; any_taken: string; fully_taken: string }>(
    `SELECT h.id, (h.closed_at IS NOT NULL) AS closed,
            count(l.id)::text AS line_count,
            count(l.id) FILTER (WHERE u.q > 0)::text AS any_taken,
            count(l.id) FILTER (WHERE u.q > 0 AND u.q >= COALESCE(l.quantity, 0))::text AS fully_taken
       FROM purchase_documents h
       LEFT JOIN purchase_document_lines l ON l.company_id = h.company_id AND l.document_id = h.id
       LEFT JOIN LATERAL (
         SELECT COALESCE(sum(c.quantity), 0) AS q
           FROM purchase_document_lines c
           JOIN purchase_documents cd ON cd.company_id = c.company_id AND cd.id = c.document_id
          WHERE c.company_id = l.company_id AND c.source_line_id = l.id AND cd.status NOT IN ('discarded', 'voided')
       ) u ON true
      WHERE h.company_id = $1 AND h.doc_type = 'purchase_order' AND h.status = 'issued' AND ($2::uuid[] IS NULL OR h.id = ANY($2::uuid[]))
      GROUP BY h.id`,
    [companyId, ids],
  );
  for (const r of rows) {
    const lineCount = Number(r.line_count);
    if (r.closed) out.set(r.id, 'closed');
    else if (lineCount > 0 && Number(r.fully_taken) === lineCount) out.set(r.id, 'billed');
    else out.set(r.id, Number(r.any_taken) > 0 ? 'partial' : 'open');
  }
  return out;
}

// ------------------------------------------------------------------ candidates

export interface CandidateRow {
  id: string;
  number: string | null;
  date: string;
  placeOfSupply: string;
  lines: Array<{ lineId: string; lineNo: number; item: { id: string; name: string }; quantity: string; remaining: string }>;
}

/** D7: the issued, open orders of a supplier, with the remaining quantity per line; an order with nothing left is left out. */
export async function listCandidates(client: PoolClient, companyId: string, supplierId: string): Promise<CandidateRow[]> {
  const { rows } = await client.query<{
    id: string;
    number: string | null;
    date: string;
    place_of_supply: string;
    line_id: string;
    line_no: number;
    item_id: string;
    item_name: string;
    quantity: string;
    used: string;
  }>(
    `SELECT h.id, h.number, to_char(h.date, 'YYYY-MM-DD') AS date, h.place_of_supply,
            l.id AS line_id, l.line_no, l.item_id, l.item_name, l.quantity::text AS quantity, COALESCE(u.q, 0)::text AS used
       FROM purchase_documents h
       JOIN purchase_document_lines l ON l.company_id = h.company_id AND l.document_id = h.id
       LEFT JOIN LATERAL (
         SELECT sum(c.quantity) AS q
           FROM purchase_document_lines c
           JOIN purchase_documents cd ON cd.company_id = c.company_id AND cd.id = c.document_id
          WHERE c.company_id = l.company_id AND c.source_line_id = l.id AND cd.status NOT IN ('discarded', 'voided')
       ) u ON true
      WHERE h.company_id = $1 AND h.supplier_id = $2 AND h.doc_type = 'purchase_order' AND h.status = 'issued'
        AND h.closed_at IS NULL AND l.quantity IS NOT NULL
      ORDER BY h.date, h.number, h.id, l.line_no`,
    [companyId, supplierId],
  );
  const byDoc = new Map<string, CandidateRow>();
  for (const r of rows) {
    const remaining = new Decimal(r.quantity).minus(r.used);
    if (!remaining.gt(0)) continue;
    const doc = byDoc.get(r.id) ?? { id: r.id, number: r.number, date: r.date, placeOfSupply: r.place_of_supply, lines: [] };
    doc.lines.push({ lineId: r.line_id, lineNo: r.line_no, item: { id: r.item_id, name: r.item_name }, quantity: new Decimal(r.quantity).toFixed(4), remaining: remaining.toFixed(4) });
    byDoc.set(r.id, doc);
  }
  return [...byDoc.values()];
}
