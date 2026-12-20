import { type Gstr3bView, type Gstr3bExportQuery } from '@books/shared';
import type { GstCtx } from './gst.types.js';
import { type Gstr3bTable } from './templates/gstr3b-pdf.js';
/**
 * T-1907 D7 - GSTR-3B file output. One `buildGstr3bWorking` pass feeds both the workbook and the PDF; the tables are built
 * once (`buildTables`) in the portal's layout and rendered two ways. The workbook needs `confirmed=true` (HANDOFF section
 * 9.4) and the guards run before any data is read. Exactly one audit row per file, in the request transaction. Labels are
 * English: this is the accountant's working paper for keying the return into the portal.
 */
export interface Gstr3bFile {
    body: Buffer;
    contentType: string;
    filename: string;
    disposition: 'attachment' | 'inline';
}
export declare function buildTables(v: Gstr3bView): Gstr3bTable[];
export declare function exportGstr3b(ctx: GstCtx, query: Gstr3bExportQuery): Promise<Gstr3bFile>;
export declare function printGstr3b(ctx: GstCtx, period: string): Promise<Gstr3bFile>;
