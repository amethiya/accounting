import type { PdfModel } from './sales.pdf.model.js';
/** The whole document. */
export declare function salesPdfHtml(m: PdfModel): string;
/** Chromium's footer: "Page x of y" (it fills the two spans). The footer cannot read the page's stylesheet, so the muted text colour is passed in. */
export declare function salesPdfFooter(m: PdfModel): string;
