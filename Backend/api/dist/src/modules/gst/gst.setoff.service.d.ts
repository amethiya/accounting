import { type CreateGstVoucherBody, type GstVoucherDraftResponse, type Gstr3bView, type LedgerDefaultKey } from '@books/shared';
import { Decimal } from 'decimal.js';
import type { GstCtx } from './gst.types.js';
interface Planned {
    key: LedgerDefaultKey;
    debit: Decimal;
    credit: Decimal;
}
/** D1: the set-off journal lines, keyed by ledger default. Zero lines are omitted. Pure. */
export declare function planSetoffLines(t61: Gstr3bView['t61']): Planned[];
export declare function createGstVoucherDraft(ctx: GstCtx, permissions: ReadonlySet<string>, period: string, body: CreateGstVoucherBody): Promise<GstVoucherDraftResponse>;
export {};
