import { type ExpenseSuggestion, type ReceiptExtractionView } from '@books/shared';
/**
 * T-1505 D6: turn a raw receipt extraction into a suggested expense. Pure: every input (the company's
 * parties, tax rates and own GSTIN, the category history) is passed in by the service, nothing is read
 * here, and money is `decimal.js` only. A suggestion never creates or posts anything (Q-EXP-19 A).
 */
export interface PartyCandidate {
    id: string;
    name: string;
    legalName: string | null;
    gstin: string | null;
}
export interface TaxRateCandidate {
    id: string;
    name: string;
    rate: string;
    cessRate: string;
}
export interface VendorMatch {
    /** The vendor GSTIN: the first extracted one that is not the company's own, valid checksums first. */
    vendorGstin: string | null;
    party: {
        id: string;
        name: string;
        by: 'gstin' | 'name';
        score: number;
    } | null;
}
/** Lower-case, punctuation to spaces, single spaces: the key for name comparison and history lookups. */
export declare function normaliseVendorName(value: string): string;
export declare function pickVendorGstin(gstins: ReceiptExtractionView['gstins'], companyGstin: string | null): string | null;
/** GSTIN first (exact), then the best fuzzy name match at or above `RECEIPT_PARTY_MATCH_MIN`. */
export declare function matchVendor(extraction: ReceiptExtractionView, companyGstin: string | null, parties: readonly PartyCandidate[]): VendorMatch;
/** D6 tax rate: none without a vendor GSTIN (unregistered vendors charge no GST); exact; else implied within 0.5 points. */
export declare function matchTaxRate(extraction: ReceiptExtractionView, vendorGstin: string | null, rates: readonly TaxRateCandidate[]): {
    id: string;
    name: string;
    rate: string;
    by: 'exact' | 'implied';
} | null;
/** D6 amount: the total, else subtotal plus tax, else null. Two decimals. */
export declare function suggestAmount(extraction: ReceiptExtractionView): string | null;
export interface SuggestInput {
    extraction: ReceiptExtractionView;
    vendor: VendorMatch;
    taxRate: ReturnType<typeof matchTaxRate>;
    category: {
        id: string;
        name: string;
    } | null;
}
export declare function buildSuggestion({ extraction, vendor, taxRate, category }: SuggestInput): ExpenseSuggestion;
