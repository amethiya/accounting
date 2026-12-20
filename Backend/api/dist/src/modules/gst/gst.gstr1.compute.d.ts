import { type Gstr1B2csRow, type Gstr1DocRow, type Gstr1DocsRow, type Gstr1HsnRow, type Gstr1NilRow, type Gstr1SectionTotals, type GstPeriodRange, type GstRuleKey, type GstSupplyCategory } from '@books/shared';
import type { OutwardDocument, OutwardLine } from '../sales/sales.gst.service.js';
/**
 * T-1902 D2-D7, D9 - the pure GSTR-1 computation. No I/O: everything it needs is in `Gstr1Input`. Money is
 * `decimal.js`, strings out, 2 dp, half-up. Statutory numbers come from `ruleAsOf` (effective-dated data), never from
 * constants (HANDOFF section 9 rule 5).
 */
export type OutwardKind = 'b2b' | 'b2cl' | 'b2cs' | 'exp';
export interface Gstr1Input {
    period: string;
    range: GstPeriodRange;
    documents: OutwardDocument[];
    /** Value of a statutory rule in force on a date. Throws when the rule is missing. */
    ruleAsOf: (key: GstRuleKey, asOf: string) => string;
    /** Stored 0 % classifications; a rate with no entry is treated as `nil_rated` (Q-GST-13 A). */
    classifications: ReadonlyMap<string, GstSupplyCategory>;
    unitMappings: ReadonlyMap<string, string>;
    uqcCodes: ReadonlySet<string>;
    hsnDescriptions: ReadonlyMap<string, string>;
}
export interface LateCreditNote {
    document: OutwardDocument;
    deadline: string;
}
export interface Gstr1Working {
    period: string;
    range: GstPeriodRange;
    rows: {
        b2b: Gstr1DocRow[];
        b2cl: Gstr1DocRow[];
        b2cs: Gstr1B2csRow[];
        cdnr: Gstr1DocRow[];
        cdnur: Gstr1DocRow[];
        exp: Gstr1DocRow[];
        nil: Gstr1NilRow[];
        hsn: Gstr1HsnRow[];
        docs: Gstr1DocsRow[];
    };
    sections: Gstr1SectionTotals[];
    totals: {
        taxable: string;
        igst: string;
        cgst: string;
        sgst: string;
        cess: string;
    };
    hsnSplit: boolean;
    lateCreditNotes: LateCreditNote[];
    /** Posted documents (not voided) whose snapshots fed the sections. */
    postedCount: number;
}
export declare const isZeroLine: (l: OutwardLine) => boolean;
/** D2: which GSTR-1 section a (non-credit-note) invoice belongs to. POS 96 is an export; 97 follows the normal rules. */
export declare function classifyInvoice(h: {
    placeOfSupply: string;
    customerGstin: string | null;
    taxRegime: 'intra' | 'inter';
    grandTotal: string;
}, b2clThreshold: string): OutwardKind;
/** D5 (Q-GST-16): the last day a credit note may reduce the liability of an invoice dated `originalDate`. */
export declare function creditNoteDeadlineDate(originalDate: string, monthDay: string): string;
/** D5: the one predicate for "too late to reduce the liability". A credit note with no original cannot be judged late. */
export declare function isLateCreditNote(cnDate: string, originalDate: string | null, monthDay: string): {
    late: boolean;
    deadline: string | null;
};
export declare function computeGstr1(input: Gstr1Input): Gstr1Working;
