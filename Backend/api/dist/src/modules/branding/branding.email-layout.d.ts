import type { DocumentBrand } from './branding.service.js';
/**
 * T-2303 D1: the one renderer for every branded mail. Pure. A 600 px table layout with inline styles only (mail clients
 * ignore stylesheets). No colour, name or logo is hard-coded: all come from the resolved brand. Every value is escaped.
 */
export interface WrapEmailInput {
    brand: DocumentBrand;
    bodyHtml: string;
    bodyText: string;
    locale: string | null;
    showLogo: boolean;
}
/** An absolute URL for the brand logo: uploaded -> API origin; a portal asset path -> web origin; absolute stays. */
export declare function absoluteLogoUrl(logoUrl: string): string;
export declare function wrapEmail(input: WrapEmailInput): {
    html: string;
    text: string;
};
/** T-2303 D5: the left side of a PDF page footer: `pdfFooter` (one line, 120 chars max) and the Powered by rule. '' when neither. Plain text; the caller escapes. */
export declare function pdfFooterText(brand: DocumentBrand, locale: string | null): string;
