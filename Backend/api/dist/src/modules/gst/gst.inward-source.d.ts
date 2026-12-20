import { type ItcBooksView } from '@books/shared';
import { type BooksDoc, type Heads } from './gst.itc-match.engine.js';
import type { GstCtx } from './gst.types.js';
import type { InwardDocument } from '../purchase/purchase.gst.service.js';
/**
 * T-1906 D1/D2/D8 - the gst module's view of books inward documents. Reads purchase and expenses through their
 * SERVICES only. Reverse-charge lines are left out of every amount (RCM credit is self-assessed, D8); the eligible ITC
 * counts only `eligible` non-RCM lines (ineligible and reversal lines are reported by T-1907 from the books).
 */
export interface InwardBooks {
    doc: BooksDoc;
    /** Document facts for display. */
    info: InwardDocument;
    eligible: Heads;
    /** True when at least one line is not reverse charge. */
    hasForwardCharge: boolean;
}
/** Posted purchase bills, debit notes and expenses dated in the range that a GSTIN-registered supplier could report. */
export declare function loadInwardBooks(ctx: Pick<GstCtx, 'client' | 'companyId'>, range: {
    from: string;
    to: string;
}): Promise<InwardBooks[]>;
export declare function toBooksView(b: InwardBooks): ItcBooksView;
