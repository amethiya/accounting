import { type SalesDocType } from '@books/shared';
import { type CopyKind } from './sales.pdf.model.js';
import type { TenancyContext } from '../../../common/context.js';
import type { SalesCtx } from '../sales.types.js';
/**
 * T-1307: renders a sales document to PDF. Gathers everything through the owning modules' services (the
 * document detail, the company profile and logo, print settings, language, bank account, brand), builds the
 * print model, lays it out, and hands the HTML to the local renderer. Synchronous in the request (D5): one
 * document takes about a second and bulk PDF is not in scope.
 */
export interface SalesPdfResult {
    pdf: Buffer;
    filename: string;
}
export declare function renderSalesDocument(ctx: SalesCtx, tenancy: TenancyContext, docType: SalesDocType, id: string, opts: {
    copy: CopyKind;
}, log: {
    debug: (obj: object, msg: string) => void;
}): Promise<SalesPdfResult>;
