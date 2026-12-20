import { type Gstr2bExtractedRow } from '@books/shared';
/**
 * T-1905 D2: reads the GSTR-2B JSON the GST portal offers (`data.gstin`, `data.rtnprd`, `data.gendt`,
 * `data.docdata.{b2b,b2ba,cdnr,cdnra}`). Pure: text in, rows out, no I/O. One row per document with the amounts of its
 * items summed, in the same shape the parser returns for the Excel (`gstr2bExtractedRow`), so matching never knows
 * the source. `isd`, `impg` and `impgsez` are counted, not stored (T-1905 scope out).
 *
 * Warnings name a section and a position only: never a supplier name or a document number (those stay out of
 * everything but the stored rows).
 */
export type JsonRow = Omit<Gstr2bExtractedRow, 'sheetRow'>;
export interface JsonReadWarning {
    code: string;
    detail: string;
}
export interface JsonReadResult {
    gstin: string | null;
    /** `MMYYYY` as in the file, or null when absent or unreadable. */
    returnPeriod: string | null;
    generatedOn: string | null;
    rows: JsonRow[];
    skipped: Array<{
        section: string;
        count: number;
    }>;
    warnings: JsonReadWarning[];
}
/** The text is not a GSTR-2B JSON document at all. */
export declare class Gst2bJsonInvalidError extends Error {
    constructor(detail: string);
}
/** `dd-mm-yyyy` (portal) or `yyyy-mm-dd` to `YYYY-MM-DD`; null when it is not a real calendar date. */
export declare function toIsoDate(v: unknown): string | null;
export declare function readGstr2bJson(text: string): JsonReadResult;
