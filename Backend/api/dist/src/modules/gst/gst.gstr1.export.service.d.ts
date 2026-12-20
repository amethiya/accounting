import { type Gstr1ExportQuery } from '@books/shared';
import type { GstCtx } from './gst.types.js';
/**
 * T-1903 - GSTR-1 file exports. One `buildGstr1Working` pass feeds all three formats. The guard order is fixed so that no
 * data is read before the user's explicit confirmation (HANDOFF section 9.4). Readiness errors never block an export;
 * their count travels in a header. Exactly one audit row per file produced, written in the request transaction.
 */
export interface Gstr1ExportFile {
    body: Buffer | string;
    contentType: string;
    filename: string;
    readinessErrors: number;
}
export declare function exportGstr1(ctx: GstCtx, query: Gstr1ExportQuery): Promise<Gstr1ExportFile>;
