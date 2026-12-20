import type { Gstr1Working } from './gst.gstr1.compute.js';
/**
 * T-1903 D2 - the ONE place the GST offline tool's GSTR-1 JSON shape lives. The format changes with GSTN releases: a
 * field-name change is made here and nowhere else; the version string and the HSN split date are data (Q-GST-18 A).
 *
 * Money never becomes a JS number: a value is wrapped as a `Num` holding its exact decimal text and `stringifyOffline`
 * writes that text as a JSON number token (2 dp for money, 3 dp for quantity).
 */
declare class Num {
    readonly text: string;
    constructor(text: string);
}
type Json = Num | string | number | boolean | Json[] | {
    [key: string]: Json | undefined;
};
/** JSON text with `Num` values written verbatim and `undefined` members dropped. Key order is insertion order. */
export declare function stringifyOffline(value: Json): string;
/** `2026-09-05` -> `05-09-2026`. */
export declare const offlineDate: (iso: string) => string;
export interface OfflineJsonOptions {
    gstin: string;
    schemaVersion: string;
    /** True when the HSN summary is the B2B / B2C split (rule `hsn_b2b_b2c_split_from`). */
    hsnSplit: boolean;
}
export declare function toOfflineJson(working: Gstr1Working, options: OfflineJsonOptions): string;
export {};
