import { Decimal } from 'decimal.js';
/**
 * T-1405 data access for debit-note arithmetic: plain SQL through the caller's client, every
 * statement filtering `company_id` on top of forced RLS (HANDOFF section 9.8). No business logic.
 */
const ZERO_DEBITED = { quantity: '0', taxable: '0.00', cgst: '0.00', sgst: '0.00', igst: '0.00', cess: '0.00' };
/**
 * Per bill line: what live debit notes (not discarded, not voided; drafts count so two drafts cannot
 * both take the same value) already took. `quantity` counts returns only (value lines have no
 * quantity); the money columns count every live debit note (T-1405 D3). `finalOnly` counts posted
 * debit notes only: the blocking check at submit and post lets the first of two competing drafts win
 * (the bill is locked, so the loser sees the winner as final). `excludeDocumentId` leaves out the
 * debit note being computed or checked.
 */
export async function debitedByBillLine(client, companyId, billLineIds, opts = {}) {
    const out = new Map();
    if (billLineIds.length === 0)
        return out;
    const { rows } = await client.query(`SELECT c.source_line_id,
            COALESCE(sum(c.quantity), 0)::text AS q,
            COALESCE(sum(c.taxable_amount), 0)::text AS t,
            COALESCE(sum(c.cgst_amount), 0)::text AS cgst,
            COALESCE(sum(c.sgst_amount), 0)::text AS sgst,
            COALESCE(sum(c.igst_amount), 0)::text AS igst,
            COALESCE(sum(c.cess_amount), 0)::text AS cess
       FROM purchase_document_lines c
       JOIN purchase_documents d ON d.company_id = c.company_id AND d.id = c.document_id
      WHERE c.company_id = $1 AND c.source_line_id = ANY($2::uuid[])
        AND d.doc_type = 'debit_note'
        AND CASE WHEN $4::boolean THEN d.status = 'posted' ELSE d.status NOT IN ('discarded', 'voided') END
        AND ($3::uuid IS NULL OR d.id <> $3::uuid)
      GROUP BY c.source_line_id`, [companyId, billLineIds, opts.excludeDocumentId ?? null, opts.finalOnly ?? false]);
    for (const r of rows)
        out.set(r.source_line_id, { quantity: r.q, taxable: r.t, cgst: r.cgst, sgst: r.sgst, igst: r.igst, cess: r.cess });
    return out;
}
export const debitedOf = (map, lineId) => map.get(lineId) ?? ZERO_DEBITED;
/** Adds a computed debit line to a running "debited so far" (several lines of one note may take from one bill line). */
export function addDebited(base, take) {
    return {
        quantity: new Decimal(base.quantity).plus(take.quantity ?? 0).toFixed(4),
        taxable: new Decimal(base.taxable).plus(take.taxable).toFixed(2),
        cgst: new Decimal(base.cgst).plus(take.cgst).toFixed(2),
        sgst: new Decimal(base.sgst).plus(take.sgst).toFixed(2),
        igst: new Decimal(base.igst).plus(take.igst).toFixed(2),
        cess: new Decimal(base.cess).plus(take.cess).toFixed(2),
    };
}
/** Line number of each given source line (for the review snapshot's "bill line" column). */
export async function lineNumbers(client, companyId, lineIds) {
    if (lineIds.length === 0)
        return new Map();
    const { rows } = await client.query(`SELECT id, line_no FROM purchase_document_lines WHERE company_id = $1 AND id = ANY($2::uuid[])`, [companyId, lineIds]);
    return new Map(rows.map((r) => [r.id, r.line_no]));
}
//# sourceMappingURL=purchase.debit-notes.repository.js.map