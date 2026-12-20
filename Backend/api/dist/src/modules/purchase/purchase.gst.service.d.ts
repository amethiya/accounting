import type { PoolClient } from 'pg';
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
export declare function listInwardDocuments(ctx: PurchaseGstCtx, range: {
    from: string;
    to: string;
}): Promise<InwardDocument[]>;
/** D3 - documents of the match window that a registered supplier could have reported (a supplier GSTIN is held). */
export declare function listUnmatchedCandidates(ctx: PurchaseGstCtx, range: {
    from: string;
    to: string;
}): Promise<InwardDocument[]>;
