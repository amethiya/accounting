import type { ItcDocumentType, ItcMatchStatus } from '@books/shared';
import { Decimal } from 'decimal.js';
export declare const ZERO: Decimal;
export interface Amounts {
    taxable: Decimal;
    igst: Decimal;
    cgst: Decimal;
    sgst: Decimal;
    cess: Decimal;
}
export type Heads = Pick<Amounts, 'igst' | 'cgst' | 'sgst' | 'cess'>;
export declare const HEADS: readonly ["taxable", "igst", "cgst", "sgst", "cess"];
export interface PortalDoc {
    id: string;
    rowKey: string;
    docType: 'invoice' | 'credit_note' | 'debit_note';
    supplierGstin: string;
    docNumberKey: string;
    docDate: string;
    itcAvailable: boolean;
    amounts: Amounts;
}
export interface BooksDoc {
    documentType: ItcDocumentType;
    id: string;
    supplierGstin: string;
    /** Normalised supplier bill number; null when the document carries none. */
    numberKey: string | null;
    date: string;
    /** The date the supplier's own document carries (falls back to the booking date). */
    billDate: string;
    /** Totals excluding reverse-charge lines (D2). */
    amounts: Amounts;
}
export type DecisionInput = {
    action: 'link';
    documentType: ItcDocumentType;
    documentId: string;
} | {
    action: 'accept';
} | {
    action: 'ignore';
};
export interface EngineInput {
    portal: PortalDoc[];
    books: BooksDoc[];
    decisions: Map<string, DecisionInput>;
    /** Documents reserved by a link decision on a row of another upload; auto passes skip them. */
    reservedDocs: Set<string>;
    /** Tolerance per head, as of the 2B document date. */
    tolerance: (asOf: string) => Decimal;
    period: {
        from: string;
        to: string;
    };
}
export interface EngineRow {
    rowKey: string | null;
    portal: PortalDoc | null;
    book: BooksDoc | null;
    status: ItcMatchStatus;
    differences: Amounts | null;
    dateDiffers: boolean;
    /** books_only only: why the document could not take part in matching. */
    reason: string | null;
}
export declare const docKey: (type: ItcDocumentType, id: string) => string;
export declare function diffAmounts(p: Amounts, b: Amounts): Amounts;
export declare function runMatch(input: EngineInput): EngineRow[];
/** Engine status of one portal row ignoring its own decision (used to validate `accept` and `ignore`). */
export declare function statusWithout(input: EngineInput, rowKey: string): ItcMatchStatus | null;
