import { type Gstr3bBooksCheckRow } from '@books/shared';
import type { Gstr3bCore } from './gst.gstr3b.compute.js';
import type { GstCtx } from './gst.types.js';
export declare function buildBooksCheck(ctx: Pick<GstCtx, 'client' | 'companyId'>, range: {
    from: string;
    to: string;
}, core: Gstr3bCore): Promise<Gstr3bBooksCheckRow[]>;
