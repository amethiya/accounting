import { type Gst2bImportErrorCode, type Gst2bSummary, type Gstr2bExtractedRow } from '@books/shared';
import { type Job } from 'bullmq';
import type { Pool } from 'pg';
import { type Gst2bImportJobData } from '../../jobs/queues.js';
export type ImportRow = Omit<Gstr2bExtractedRow, 'sheetRow'>;
export interface RawImport {
    gstin: string | null;
    /** `MMYYYY` or null. */
    returnPeriod: string | null;
    rows: ImportRow[];
    skipped: Array<{
        section: string;
        count: number;
    }>;
    warnings: Array<{
        code: string;
        detail: string;
    }>;
}
/** An import that stops for a reason the file itself causes: never retried. */
export declare class ImportRefusal extends Error {
    readonly code: Gst2bImportErrorCode;
    constructor(code: Gst2bImportErrorCode);
}
/**
 * D5: bad supplier GSTINs dropped with a warning; rows with the same key within a file are summed and warned, except
 * that an amendment section row (b2ba/cdnra) replaces an original-section row of the same document (summing an
 * amendment onto its original would double the amounts).
 */
export declare function finaliseRows(rows: ImportRow[]): {
    rows: Array<{
        row: ImportRow;
        rowKey: string;
        docNumberKey: string;
    }>;
    warnings: Array<{
        code: string;
        detail: string;
    }>;
};
export declare function buildSummary(rows: Array<{
    row: ImportRow;
}>, skipped: Array<{
    section: string;
    count: number;
}>, warnings: Array<{
    code: string;
    detail: string;
}>): Gst2bSummary;
export declare function processUpload(job: Job<Gst2bImportJobData>): Promise<void>;
/**
 * At worker start-up, queue every live upload that is `queued`, or `processing` for more than 10 minutes. A
 * platform-scope read of ids only; each job then runs company-scoped. The job id makes a repeat enqueue a no-op.
 */
export declare function sweepPending(db?: Pool): Promise<number>;
