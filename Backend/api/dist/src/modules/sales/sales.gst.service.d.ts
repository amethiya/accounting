import type { PoolClient } from 'pg';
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
export declare function listOutwardDocuments(ctx: SalesGstCtx, range: {
    from: string;
    to: string;
}): Promise<OutwardDocument[]>;
/** Drafts and in-review invoices/credit notes dated in the range: "not included until posted". */
export declare function countUnposted(ctx: SalesGstCtx, range: {
    from: string;
    to: string;
}): Promise<number>;
