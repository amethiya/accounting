import type { CreditedSoFar } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * Per invoice line: what live credit notes (not discarded, not voided; drafts count so two drafts
 * cannot both take the same value) already took. `quantity` counts returns only (value lines
 * have no quantity); the money columns count every live credit note (T-1305 D3).
 * `excludeDocumentId` leaves out the credit note being computed or checked.
 */
export declare function creditedByInvoiceLine(client: PoolClient, companyId: string, invoiceLineIds: string[], excludeDocumentId?: string): Promise<Map<string, CreditedSoFar>>;
export declare const creditedOf: (map: Map<string, CreditedSoFar>, lineId: string) => CreditedSoFar;
/** Adds a computed credit line to a running "credited so far" (several lines of one note may take from one invoice line). */
export declare function addCredited(base: CreditedSoFar, take: {
    quantity: string | null;
    taxable: string;
    cgst: string;
    sgst: string;
    igst: string;
    cess: string;
}): CreditedSoFar;
/** Line number of each given source line (for the review snapshot's "invoice line" column). */
export declare function lineNumbers(client: PoolClient, companyId: string, lineIds: string[]): Promise<Map<string, number>>;
/** For invoice lines taken from a delivery challan: the challan line's godown (the goods left from there, T-1305 D4). */
export declare function challanGodowns(client: PoolClient, companyId: string, invoiceLineIds: string[]): Promise<Map<string, string>>;
