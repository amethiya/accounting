import { type Gstr3bHeads, type Gstr3bView, type GstSupplyCategory } from '@books/shared';
import { Decimal } from 'decimal.js';
import type { Gstr1Working } from './gst.gstr1.compute.js';
import type { InwardDocument } from '../purchase/purchase.gst.service.js';
export type Heads = {
    igst: Decimal;
    cgst: Decimal;
    sgst: Decimal;
    cess: Decimal;
};
export declare const zeroHeads: () => Heads;
export declare const fmt: (h: Heads) => Gstr3bHeads;
export interface ItcFigures {
    claimable: Heads;
    deferred: Heads;
    deferredCount: number;
    blockedAndReversal: Heads;
    pastDeadline: Heads;
    pastDeadlineCount: number;
    fallback: boolean;
}
export interface Gstr3bInput {
    gstr1: Gstr1Working;
    inward: InwardDocument[];
    classifications: ReadonlyMap<string, GstSupplyCategory>;
    itc: ItcFigures;
}
export interface Gstr3bCore extends Omit<Gstr3bView, 'period' | 'range' | 'company' | 'basis' | 'booksCheck' | 'checks' | 'generatedAt'> {
    /** For the books check: the eligible non-RCM credit of documents dated in the period (books view, net of debit notes). */
    booksEligibleForward: Heads;
}
export declare function computeGstr3b(input: Gstr3bInput): Gstr3bCore;
