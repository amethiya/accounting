import type { Gstr1Working } from './gst.gstr1.compute.js';
import type { TemplateSheet } from '../../lib/excel.js';
/** `27` -> `27-Maharashtra`, the template's place-of-supply text. */
export declare const posText: (code: string) => string;
export declare function toOfflineSheets(working: Gstr1Working): TemplateSheet[];
