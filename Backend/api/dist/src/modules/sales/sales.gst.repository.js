export async function listOutwardHeaders(client, companyId, from, to) {
    const { rows } = await client.query(`SELECT d.id, d.doc_type::text AS doc_type, d.status::text AS status, d.number, d.series_key, d.series_seq::text AS series_seq,
            d.date::text AS date, d.customer_gstin, d.customer_name, d.customer_state_code::text AS customer_state_code,
            d.place_of_supply::text AS place_of_supply, d.supplier_state_code::text AS supplier_state_code,
            d.tax_regime::text AS tax_regime, d.taxable_total::text AS taxable_total, d.cgst_total::text AS cgst_total,
            d.sgst_total::text AS sgst_total, d.igst_total::text AS igst_total, d.cess_total::text AS cess_total,
            d.grand_total::text AS grand_total, d.credit_note_kind::text AS credit_note_kind, d.original_invoice_id,
            o.number AS orig_number, o.date::text AS orig_date, o.grand_total::text AS orig_grand_total,
            o.customer_gstin AS orig_customer_gstin, o.place_of_supply::text AS orig_place_of_supply,
            o.tax_regime::text AS orig_tax_regime
       FROM sales_documents d
       LEFT JOIN sales_documents o ON o.id = d.original_invoice_id AND o.company_id = d.company_id
      WHERE d.company_id = $1
        AND d.doc_type IN ('sales_invoice', 'credit_note')
        AND d.status IN ('posted', 'voided')
        AND d.date BETWEEN $2::date AND $3::date
      ORDER BY d.date, d.series_key, d.series_seq, d.number, d.id`, [companyId, from, to]);
    return rows;
}
export async function listOutwardLines(client, companyId, documentIds) {
    if (documentIds.length === 0)
        return [];
    const { rows } = await client.query(`SELECT l.document_id, l.line_no, l.item_id, l.item_name, l.item_type::text AS item_type, l.hsn_code, l.unit,
            l.quantity::text AS quantity, l.taxable_amount::text AS taxable_amount, l.tax_rate_id, l.tax_rate::text AS tax_rate,
            l.cess_rate::text AS cess_rate, l.cgst_amount::text AS cgst_amount, l.sgst_amount::text AS sgst_amount,
            l.igst_amount::text AS igst_amount, l.cess_amount::text AS cess_amount
       FROM sales_document_lines l
      WHERE l.company_id = $1 AND l.document_id = ANY($2::uuid[])
      ORDER BY l.document_id, l.line_no`, [companyId, documentIds]);
    return rows;
}
export async function countUnposted(client, companyId, from, to) {
    const { rows } = await client.query(`SELECT count(*)::text AS n FROM sales_documents
      WHERE company_id = $1 AND doc_type IN ('sales_invoice', 'credit_note') AND status IN ('draft', 'issued')
        AND date BETWEEN $2::date AND $3::date`, [companyId, from, to]);
    return Number(rows[0]?.n ?? 0);
}
//# sourceMappingURL=sales.gst.repository.js.map