import type { DocumentBrand } from '../../branding/branding.service.js';
/**
 * T-1907 D7 - the HTML of the GSTR-3B print. Pure functions over a resolved model. The only colour values come from the
 * brand, as CSS variables on `:root` (HANDOFF section 9 rule 6); the rules below use `var(--color-*)` only. Every
 * interpolation goes through the escaping `html` tag. A4 portrait, header and footer in the report PDF layout.
 */
export interface Gstr3bTable {
    /** Sheet name for the workbook (cut to 31 characters). */
    sheet: string;
    title: string;
    note?: string;
    columns: {
        label: string;
        kind: 'text' | 'money';
        width?: number;
    }[];
    rows: {
        cells: (string | null)[];
        kind?: 'data' | 'group' | 'total' | 'note';
    }[];
}
export interface Gstr3bPdfModel {
    brand: DocumentBrand;
    company: {
        name: string;
        gstin: string;
    };
    title: string;
    periodLine: string;
    basisLine: string;
    tables: Gstr3bTable[];
    footerLeft: string;
}
export declare function gstr3bPdfHtml(m: Gstr3bPdfModel): string;
/** The footer Chromium repeats on every page; it fills `.pageNumber` and `.totalPages`. The colour is the brand's. */
export declare function gstr3bPdfFooter(m: Gstr3bPdfModel): string;
