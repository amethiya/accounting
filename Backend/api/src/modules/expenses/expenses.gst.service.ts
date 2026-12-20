import type { PoolClient } from 'pg';

import * as repo from './expenses.gst.repository.js';
import type { InwardDocument, InwardLine } from '../purchase/purchase.gst.service.js';

/**
 * T-1906 D1 - the gst module's read-only window onto posted expenses, returned in the same shape as purchase
 * documents. The vendor GSTIN is the snapshot taken at posting, else the party's. Never recomputes tax.
 */
export interface ExpensesGstCtx {
  client: PoolClient;
  companyId: string;
}

export async function listInwardDocuments(ctx: ExpensesGstCtx, range: { from: string; to: string }): Promise<InwardDocument[]> {
  const headers = await repo.listInwardHeaders(ctx.client, ctx.companyId, range.from, range.to);
  const lines = await repo.listInwardLines(
    ctx.client,
    ctx.companyId,
    headers.map((h) => h.id),
  );
  const byDoc = new Map<string, InwardLine[]>();
  for (const l of lines) {
    const list = byDoc.get(l.expense_id) ?? [];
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
    byDoc.set(l.expense_id, list);
  }
  return headers.map((h) => ({
    id: h.id,
    documentType: 'expense' as const,
    number: h.number,
    date: h.date,
    supplierName: h.vendor_name,
    supplierGstin: h.vendor_gstin,
    supplierBillNumber: h.vendor_bill_number,
    supplierBillDate: h.vendor_bill_date,
    supplierStateCode: h.vendor_state_code,
    placeOfSupply: h.place_of_supply,
    taxRegime: h.tax_regime,
    originalBillId: null,
    originalSupplierBillNumber: null,
    lines: byDoc.get(h.id) ?? [],
  }));
}

export async function listUnmatchedCandidates(ctx: ExpensesGstCtx, range: { from: string; to: string }): Promise<InwardDocument[]> {
  return (await listInwardDocuments(ctx, range)).filter((d) => d.supplierGstin !== null && d.supplierGstin !== '');
}
