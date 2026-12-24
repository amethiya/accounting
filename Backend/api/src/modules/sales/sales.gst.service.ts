import type { PoolClient } from 'pg';

import * as repo from './sales.gst.repository.js';

/**
 * T-1902 D1 - the gst module's read-only window onto approved outward documents. Returns POSTED sales invoices and
 * credit notes (plus VOIDED ones, which Table 13 needs) as header and line snapshots; it never recomputes tax. It
 * takes no permission decisions: the gst module does.
 */
export interface SalesGstCtx {
  client: PoolClient;
  companyId: string;
}

export interface OutwardLine {
  lineNo: number;
  itemId: string;
  itemName: string;
  itemType: 'goods' | 'service';
  hsnCode: string | null;
  unit: string;
  quantity: string | null;
  taxableAmount: string;
  taxRateId: string;
  taxRate: string;
  cessRate: string;
  cgst: string;
  sgst: string;
  igst: string;
  cess: string;
}

export interface OutwardOriginal {
  number: string;
  date: string;
  grandTotal: string;
  customerGstin: string | null;
  placeOfSupply: string;
  taxRegime: 'intra' | 'inter';
}

export interface OutwardDocument {
  id: string;
  docType: 'sales_invoice' | 'credit_note';
  status: 'posted' | 'voided';
  number: string | null;
  seriesKey: string | null;
  seriesSeq: string | null;
  date: string;
  customerGstin: string | null;
  customerName: string;
  customerStateCode: string;
  placeOfSupply: string;
  supplierStateCode: string | null;
  taxRegime: 'intra' | 'inter';
  grandTotal: string;
  creditNoteKind: 'return' | 'adjustment' | null;
  original: OutwardOriginal | null;
  lines: OutwardLine[];
}

export async function listOutwardDocuments(ctx: SalesGstCtx, range: { from: string; to: string }): Promise<OutwardDocument[]> {
  const headers = await repo.listOutwardHeaders(ctx.client, ctx.companyId, range.from, range.to);
  const lines = await repo.listOutwardLines(
    ctx.client,
    ctx.companyId,
    headers.filter((h) => h.status === 'posted').map((h) => h.id),
  );
  const byDoc = new Map<string, OutwardLine[]>();
  for (const l of lines) {
    const list = byDoc.get(l.document_id) ?? [];
    list.push({
      lineNo: l.line_no,
      itemId: l.item_id,
      itemName: l.item_name,
      itemType: l.item_type,
      hsnCode: l.hsn_code,
      unit: l.unit,
      quantity: l.quantity,
      taxableAmount: l.taxable_amount,
      taxRateId: l.tax_rate_id,
      taxRate: l.tax_rate,
      cessRate: l.cess_rate,
      cgst: l.cgst_amount,
      sgst: l.sgst_amount,
      igst: l.igst_amount,
      cess: l.cess_amount,
    });
    byDoc.set(l.document_id, list);
  }
  return headers.map((h) => ({
    id: h.id,
    docType: h.doc_type,
    status: h.status,
    number: h.number,
    seriesKey: h.series_key,
    seriesSeq: h.series_seq,
    date: h.date,
    customerGstin: h.customer_gstin,
    customerName: h.customer_name,
    customerStateCode: h.customer_state_code,
    placeOfSupply: h.place_of_supply,
    supplierStateCode: h.supplier_state_code,
    taxRegime: h.tax_regime,
    grandTotal: h.grand_total,
    creditNoteKind: h.credit_note_kind,
    original:
      h.original_invoice_id && h.orig_number !== null && h.orig_date !== null
        ? {
            number: h.orig_number,
            date: h.orig_date,
            grandTotal: h.orig_grand_total ?? '0',
            customerGstin: h.orig_customer_gstin,
            placeOfSupply: h.orig_place_of_supply ?? h.place_of_supply,
            taxRegime: h.orig_tax_regime ?? h.tax_regime,
          }
        : null,
    lines: byDoc.get(h.id) ?? [],
  }));
}

/** Drafts and in-review invoices/credit notes dated in the range: "not included until posted". */
export async function countUnposted(ctx: SalesGstCtx, range: { from: string; to: string }): Promise<number> {
  return repo.countUnposted(ctx.client, ctx.companyId, range.from, range.to);
}
