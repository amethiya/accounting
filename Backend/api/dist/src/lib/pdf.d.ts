export interface PdfOptions {
    format: 'A4' | 'A5';
    /** Print margins (CSS lengths). */
    margin: {
        top: string;
        right: string;
        bottom: string;
        left: string;
    };
    /** The footer markup; Chromium fills `.pageNumber` and `.totalPages`. */
    footerTemplate: string;
    /** The module-owned reason raised when the renderer is unavailable (T-1407); defaults to the sales one. */
    unavailableReason?: 'SALES_PDF_UNAVAILABLE' | 'PURCHASE_PDF_UNAVAILABLE' | 'REPORTS_PDF_UNAVAILABLE';
    /** Landscape orientation (T-1702: wide report tables). Defaults to portrait. */
    landscape?: boolean;
}
export interface PdfResult {
    pdf: Buffer;
    /** Requests the route handler aborted (anything that was not a `data:` URL). Expected to be 0. */
    blockedRequests: number;
}
/** Renders `html` to a PDF. Throws `SALES_PDF_UNAVAILABLE` when Chromium is missing, crashes or times out. */
export declare function renderPdf(html: string, options: PdfOptions): Promise<PdfResult>;
/** Closes the shared browser (server shutdown). */
export declare function closePdfBrowser(): Promise<void>;
