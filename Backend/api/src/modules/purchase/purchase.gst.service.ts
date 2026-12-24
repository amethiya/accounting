import type { PoolClient } from 'pg';

import * as repo from './purchase.gst.repository.js';

/**
 * T-1906 D1 - the gst module's read-only window onto posted purchase bills and purchase debit notes. Header and line
 * snapshots; it never recomputes tax and takes no permission decisions (the gst module does).
 */
export interface PurchaseGstCtx {
  client: PoolClient;
  companyId: string;
}

export interface InwardLine {
  lineNo: number;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
  reverseCharge: boolean;
  itcEligibility: 'eligible' | 'ineligible' | 'reversal';
  itcAmount: string;
  costTaxAmount: string;
  taxRateId: string | null;
  taxRate: string;
  cessRate: string;
}

export interface InwardDocument {
  id: string;
  documentType: 'purchase_bill' | 'debit_note' | 'expense';
  number: string | null;
  date: string;
  supplierName: string;
  supplierGstin: string | null;
  supplierBillNumber: string | null;
  supplierBillDate: string | null;
  supplierStateCode: string;
  placeOfSupply: string;
  taxRegime: 'intra' | 'inter';
  /** Debit notes only: the original bill and its supplier bill number. */
  originalBillId: string | null;
  originalSupplierBillNumber: string | null;
  lines: InwardLine[];
}

export async function listInwardDocuments(ctx: PurchaseGstCtx, range: { from: string; to: string }): Promise<InwardDocument[]> {
  const headers = await repo.listInwardHeaders(ctx.client, ctx.companyId, range.from, range.to);
  const lines = await repo.listInwardLines(
    ctx.client,
    ctx.companyId,
    headers.map((h) => h.id),
  );
  const byDoc = new Map<string, InwardLine[]>();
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
export async function listUnmatchedCandidates(ctx: PurchaseGstCtx, range: { from: string; to: string }): Promise<InwardDocument[]> {
  return (await listInwardDocuments(ctx, range)).filter((d) => d.supplierGstin !== null && d.supplierGstin !== '');
}
