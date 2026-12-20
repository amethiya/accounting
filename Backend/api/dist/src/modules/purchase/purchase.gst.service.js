import * as repo from './purchase.gst.repository.js';
export async function listInwardDocuments(ctx, range) {
    const headers = await repo.listInwardHeaders(ctx.client, ctx.companyId, range.from, range.to);
    const lines = await repo.listInwardLines(ctx.client, ctx.companyId, headers.map((h) => h.id));
    const byDoc = new Map();
    for (const l of lines) {
        const list = byDoc.get(l.document_id) ?? [];
        list.push({
            lineNo: l.line_no,
            taxable: l.taxable_amount,
            cgst: l.cgst_amount,
            sgst: l.sgst_amount,
            igst: l.igst_amount,
            cess: l.cess_amount,
            reverseCharge: l.reverse_charge,
            itcEligibility: l.itc_eligibility,
            itcAmount: l.itc_amount,
            costTaxAmount: l.cost_tax_amount,
            taxRateId: l.tax_rate_id,
            taxRate: l.tax_rate,
            cessRate: l.cess_rate,
        });
        byDoc.set(l.document_id, list);
    }
    return headers.map((h) => ({
        id: h.id,
        documentType: h.doc_type,
        number: h.number,
        date: h.date,
        supplierName: h.supplier_name,
        supplierGstin: h.supplier_gstin,
        supplierBillNumber: h.supplier_bill_number,
        supplierBillDate: h.supplier_bill_date,
        supplierStateCode: h.supplier_state_code,
        placeOfSupply: h.place_of_supply,
        taxRegime: h.tax_regime,
        originalBillId: h.original_bill_id,
        originalSupplierBillNumber: h.original_supplier_bill_number,
        lines: byDoc.get(h.id) ?? [],
    }));
}
/** D3 - documents of the match window that a registered supplier could have reported (a supplier GSTIN is held). */
export async function listUnmatchedCandidates(ctx, range) {
    return (await listInwardDocuments(ctx, range)).filter((d) => d.supplierGstin !== null && d.supplierGstin !== '');
}
//# sourceMappingURL=purchase.gst.service.js.map