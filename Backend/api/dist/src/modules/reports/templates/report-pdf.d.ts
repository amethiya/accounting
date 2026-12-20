import type { DocumentBrand } from '../../branding/branding.service.js';
/**
 * T-1702 D5 - the HTML of a report PDF, as pure functions over a resolved model (all text already in the
 * requester's language). The only colour values come from the brand, through `generateCssVars`, as variables on
 * `:root`; the rules below reference `var(--color-*)`, `var(--radius)` and `var(--font-family)` only (HANDOFF 9.6).
 * Every interpolation goes through the escaping `html` tag. No script, no external reference.
 */
export interface ReportPdfModel {
    brand: DocumentBrand;
    locale: string;
    orientation: 'portrait' | 'landscape';
    company: {
        name: string;
        addressLines: string[];
        gstinLine: string | null;
    };
    title: string;
    period: string | null;
    filters: string[];
    /** T-1711: party block lines and letter paragraphs, between the heading and the table. */
    preamble?: {
        lines: string[];
        paragraphs: string[];
    };
    columns: {
        key: string;
        label: string;
        align: 'left' | 'right' | 'center';
        nowrap?: boolean;
    }[];
    rows: {
        kind: 'data' | 'group' | 'subtotal' | 'total' | 'note';
        depth: number;
        cells: Record<string, string>;
    }[];
    footnotes: string[];
    footerLeft: string;
    pageLabel: string;
    ofLabel: string;
}
export declare function reportPdfHtml(m: ReportPdfModel): string;
/** The footer Chromium repeats on every page; it fills `.pageNumber` and `.totalPages`. The colour is the brand's. */
export declare function reportPdfFooter(m: ReportPdfModel): string;
