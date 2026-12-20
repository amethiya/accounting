export async function listInwardHeaders(client, companyId, from, to) {
    const { rows } = await client.query(`SELECT d.id, d.doc_type::text AS doc_type, d.number, d.date::text AS date, d.supplier_name, d.supplier_gstin,
            d.supplier_state_code::text AS supplier_state_code, d.place_of_supply::text AS place_of_supply,
            d.tax_regime::text AS tax_regime, d.supplier_bill_number, d.supplier_bill_date::text AS supplier_bill_date,
            d.original_bill_id, o.supplier_bill_number AS original_supplier_bill_number
       FROM purchase_documents d
       LEFT JOIN purchase_documents o ON o.id = d.original_bill_id AND o.company_id = d.company_id
      WHERE d.company_id = $1
        AND d.doc_type IN ('purchase_bill', 'debit_note')
        AND d.status = 'posted'
        AND d.date BETWEEN $2::date AND $3::date
      ORDER BY d.date, d.series_key, d.series_seq, d.number, d.id`, [companyId, from, to]);
    return rows;
}
export async function listInwardLines(client, companyId, documentIds) {
    if (documentIds.length === 0)
        return [];
    const { rows } = await client.query(`SELECT l.document_id, l.line_no, l.taxable_amount::text AS taxable_amount, l.cgst_amount::text AS cgst_amount,
            l.sgst_amount::text AS sgst_amount, l.igst_amount::text AS igst_amount, l.cess_amount::text AS cess_amount,
            l.reverse_charge, l.itc_eligibility::text AS itc_eligibility, l.itc_amount::text AS itc_amount,
            l.cost_tax_amount::text AS cost_tax_amount, l.tax_rate_id, l.tax_rate::text AS tax_rate, l.cess_rate::text AS cess_rate
       FROM purchase_document_lines l
      WHERE l.company_id = $1 AND l.document_id = ANY($2::uuid[])
      ORDER BY l.document_id, l.line_no`, [companyId, documentIds]);
    return rows;
}
//# sourceMappingURL=purchase.gst.repository.js.map