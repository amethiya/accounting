import type { PurchasePdfModel } from './purchase.pdf.model.js';
/** The whole document. */
export declare function purchasePdfHtml(m: PurchasePdfModel): string;
/** Chromium's footer: "Page x of y". The footer cannot read the page's stylesheet, so the muted text colour is passed in. */
export declare function purchasePdfFooter(m: PurchasePdfModel): string;
