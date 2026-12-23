import type { SalesDocType } from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';

/**
 * T-1304: data access for quotations, sales orders and delivery challans: the issue stamp,
 * outcome, close and reopen stamps, live-target counts, derived statuses and conversion
 * candidates. Data access only; every rule is in `sales.orders.service.ts` and
 * `sales.conversions.service.ts`. Every query filters `company_id`. Quantities stay decimal
 * strings or `Decimal` (HANDOFF section 9.7). "Live" means a document that is not discarded or voided
 * (drafts count, as in `sales.links.ts`).
 */

/** Issue stamps (draft to issued). A quotation starts its outcome at `open`. Returns the new version. */
export async function markIssued(
  client: PoolClient,
  companyId: string,
  id: string,
  stamp: { number: string; seriesKey: string; seriesSeq: number; financialYearId: string; issuedBy: string; approvedBy: string; updatedBy: string },
): Promise<number> {
  const { rows } = await client.query<{ version: number }>(
    `UPDATE sales_documents
        SET status = 'issued', number = $3, series_key = $4, series_seq = $5, financial_year_id = $6,
            issued_by = $7, issued_at = now(), approved_by = $8,
            quotation_outcome = CASE WHEN doc_type = 'quotation' THEN 'open'::quotation_outcome ELSE quotation_outcome END,
            version = version + 1, updated_by = $9, updated_at = now()
      WHERE company_id = $1 AND id = $2 AND status = 'draft' RETURNING version`,
    [companyId, id, stamp.number, stamp.seriesKey, stamp.seriesSeq, stamp.financialYearId, stamp.issuedBy, stamp.approvedBy, stamp.updatedBy],
  );
  if (!rows[0]) throw new Error(`sales document ${id} could not be issued: it is not a draft.`);
  return rows[0].version;
}

export async function setOutcome(client: PoolClient, companyId: string, id: string, outcome: 'open' | 'accepted' | 'declined', userId: string): Promise<number> {
  const { rows } = await client.query<{ version: number }>(
    `UPDATE sales_documents SET quotation_outcome = $3::quotation_outcome, version = version + 1, updated_by = $4, updated_at = now()
      WHERE company_id = $1 AND id = $2 AND doc_type = 'quotation' AND status = 'issued' RETURNING version`,
    [companyId, id, outcome, userId],
  );
  if (!rows[0]) throw new Error(`quotation ${id} could not take an outcome: it is not an issued quotation.`);
  return rows[0].version;
}

export async function setClosed(client: PoolClient, companyId: string, id: string, userId: string, reason: string | null): Promise<number> {
  const { rows } = await client.query<{ version: number }>(
    `UPDATE sales_documents SET closed_at = now(), closed_by = $3, close_reason = $4, version = version + 1, updated_by = $3, updated_at = now()
      WHERE company_id = $1 AND id = $2 AND doc_type = 'sales_order' AND status = 'issued' AND closed_at IS NULL RETURNING version`,
    [companyId, id, userId, reason],
  );
  if (!rows[0]) throw new Error(`sales order ${id} could not be closed.`);
  return rows[0].version;
}

export async function setReopened(client: PoolClient, companyId: string, id: string, userId: string): Promise<number> {
  const { rows } = await client.query<{ version: number }>(
    `UPDATE sales_documents SET closed_at = NULL, closed_by = NULL, close_reason = NULL, version = version + 1, updated_by = $3, updated_at = now()
      WHERE company_id = $1 AND id = $2 AND doc_type = 'sales_order' AND status = 'issued' AND closed_at IS NOT NULL RETURNING version`,
    [companyId, id, userId],
  );
  if (!rows[0]) throw new Error(`sales order ${id} could not be reopened.`);
  return rows[0].version;
}

/** Live documents that take lines from this one, counted per document type (a document counts once). */
export async function countLiveTargets(client: PoolClient, companyId: string, documentId: string): Promise<Array<{ docType: SalesDocType; count: number }>> {
  const { rows } = await client.query<{ doc_type: SalesDocType; n: string }>(
    `SELECT d.doc_type, count(DISTINCT d.id)::text AS n
       FROM sales_document_lines l
       JOIN sales_documents d ON d.company_id = l.company_id AND d.id = l.document_id
      WHERE l.company_id = $1 AND l.source_document_id = $2 AND d.status NOT IN ('discarded', 'voided')
      GROUP BY d.doc_type ORDER BY d.doc_type`,
    [companyId, documentId],
  );
  return rows.map((r) => ({ docType: r.doc_type, count: Number(r.n) }));
}

// ------------------------------------------------------------ derived statuses

interface Aggregate {
  id: string;
  status: string;
  quotationOutcome: string | null;
  validUntil: string | null;
  closed: boolean;
  lineCount: number;
  anyTaken: number;
  fullyTaken: number;
  targets: number;
}

/**
 * D5: the derived status of issued quotations, orders and challans, computed in the read and never stored.
 * `ids = null` covers every document of the type in the company. `today` is the company date (IST).
 * Documents that are not issued (draft, voided, discarded) have no derived status.
 */
export async function derivedStatuses(
  client: PoolClient,
  companyId: string,
  docType: SalesDocType,
  ids: string[] | null,
  today: string,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (docType === 'sales_invoice' || docType === 'credit_note') return out;
  if (ids !== null && ids.length === 0) return out;
  const { rows } = await client.query<{
    id: string;
    status: string;
    quotation_outcome: string | null;
    valid_until: string | null;
    closed: boolean;
    line_count: string;
    any_taken: string;
    fully_taken: string;
    targets: string;
  }>(
    `SELECT h.id, h.status::text AS status, h.quotation_outcome::text AS quotation_outcome, to_char(h.valid_until, 'YYYY-MM-DD') AS valid_until,
            (h.closed_at IS NOT NULL) AS closed,
            count(l.id)::text AS line_count,
            count(l.id) FILTER (WHERE u.q > 0)::text AS any_taken,
            count(l.id) FILTER (WHERE u.q > 0 AND u.q >= COALESCE(l.quantity, 0))::text AS fully_taken,
            (SELECT count(DISTINCT d.id) FROM sales_document_lines tl
               JOIN sales_documents d ON d.company_id = tl.company_id AND d.id = tl.document_id
              WHERE tl.company_id = h.company_id AND tl.source_document_id = h.id AND d.status NOT IN ('discarded', 'voided'))::text AS targets
       FROM sales_documents h
       LEFT JOIN sales_document_lines l ON l.company_id = h.company_id AND l.document_id = h.id
       LEFT JOIN LATERAL (
         SELECT COALESCE(sum(c.quantity), 0) AS q
           FROM sales_document_lines c
           JOIN sales_documents cd ON cd.company_id = c.company_id AND cd.id = c.document_id
          WHERE c.company_id = l.company_id AND c.source_line_id = l.id AND cd.status NOT IN ('discarded', 'voided')
       ) u ON true
      WHERE h.company_id = $1 AND h.doc_type = $2::sales_doc_type AND h.status = 'issued' AND ($3::uuid[] IS NULL OR h.id = ANY($3::uuid[]))
      GROUP BY h.id`,
    [companyId, docType, ids],
  );
  for (const r of rows) {
    const a: Aggregate = {
      id: r.id,
      status: r.status,
      quotationOutcome: r.quotation_outcome,
      validUntil: r.valid_until,
      closed: r.closed,
      lineCount: Number(r.line_count),
      anyTaken: Number(r.any_taken),
      fullyTaken: Number(r.fully_taken),
      targets: Number(r.targets),
    };
    out.set(a.id, statusOf(docType, a, today));
  }
  return out;
}

function statusOf(docType: SalesDocType, a: Aggregate, today: string): string {
  if (docType === 'quotation') {
    if (a.quotationOutcome === 'declined') return 'declined';
    if (a.targets > 0) return 'converted';
    if (a.quotationOutcome === 'accepted') return 'accepted';
    if (a.validUntil !== null && a.validUntil < today) return 'expired';
    return 'open';
  }
  if (docType === 'sales_order') {
    if (a.closed) return 'closed';
    if (a.lineCount > 0 && a.fullyTaken === a.lineCount) return 'fulfilled';
    return a.anyTaken > 0 ? 'partial' : 'open';
  }
  if (a.lineCount > 0 && a.fullyTaken === a.lineCount) return 'invoiced';
  if (a.anyTaken > 0) return 'partial';
  if (docType === 'proforma_invoice') return a.validUntil !== null && a.validUntil < today ? 'expired' : 'open';
  return 'pending';
}

// ------------------------------------------------------------------ candidates

export interface CandidateRow {
  id: string;
  docType: SalesDocType;
  number: string | null;
  date: string;
  lines: Array<{ lineId: string; lineNo: number; item: { id: string; name: string }; quantity: string; remaining: string }>;
}

/**
 * D9: the issued sources of the given types for a customer, with the remaining quantity per line.
 * Closed orders and declined quotations are left out, and so is a document with nothing left.
 */
export async function listCandidates(client: PoolClient, companyId: string, customerId: string, sourceTypes: readonly SalesDocType[]): Promise<CandidateRow[]> {
  const { rows } = await client.query<{
    id: string;
    doc_type: SalesDocType;
    number: string | null;
    date: string;
    line_id: string;
    line_no: number;
    item_id: string;
    item_name: string;
    quantity: string;
    used: string;
  }>(
    `SELECT h.id, h.doc_type, h.number, to_char(h.date, 'YYYY-MM-DD') AS date,
            l.id AS line_id, l.line_no, l.item_id, l.item_name, l.quantity::text AS quantity, COALESCE(u.q, 0)::text AS used
       FROM sales_documents h
       JOIN sales_document_lines l ON l.company_id = h.company_id AND l.document_id = h.id
       LEFT JOIN LATERAL (
         SELECT sum(c.quantity) AS q
           FROM sales_document_lines c
           JOIN sales_documents cd ON cd.company_id = c.company_id AND cd.id = c.document_id
          WHERE c.company_id = l.company_id AND c.source_line_id = l.id AND cd.status NOT IN ('discarded', 'voided')
       ) u ON true
      WHERE h.company_id = $1 AND h.customer_id = $2 AND h.doc_type = ANY($3::sales_doc_type[]) AND h.status = 'issued'
        AND h.closed_at IS NULL AND h.quotation_outcome IS DISTINCT FROM 'declined' AND l.quantity IS NOT NULL
      ORDER BY h.date, h.number, h.id, l.line_no`,
    [companyId, customerId, sourceTypes],
  );
  const byDoc = new Map<string, CandidateRow>();
  for (const r of rows) {
    const remaining = new Decimal(r.quantity).minus(r.used);
    if (!remaining.gt(0)) continue;
    const doc = byDoc.get(r.id) ?? { id: r.id, docType: r.doc_type, number: r.number, date: r.date, lines: [] };
    doc.lines.push({ lineId: r.line_id, lineNo: r.line_no, item: { id: r.item_id, name: r.item_name }, quantity: new Decimal(r.quantity).toFixed(4), remaining: remaining.toFixed(4) });
    byDoc.set(r.id, doc);
  }
  return [...byDoc.values()];
}
