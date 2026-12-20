import type { CreditedSoFar } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * Per bill line: what live debit notes (not discarded, not voided; drafts count so two drafts cannot
 * both take the same value) already took. `quantity` counts returns only (value lines have no
 * quantity); the money columns count every live debit note (T-1405 D3). `finalOnly` counts posted
 * debit notes only: the blocking check at submit and post lets the first of two competing drafts win
 * (the bill is locked, so the loser sees the winner as final). `excludeDocumentId` leaves out the
 * debit note being computed or checked.
 */
export declare function debitedByBillLine(client: PoolClient, companyId: string, billLineIds: string[], opts?: {
    excludeDocumentId?: string;
    finalOnly?: boolean;
}): Promise<Map<string, CreditedSoFar>>;
export declare const debitedOf: (map: Map<string, CreditedSoFar>, lineId: string) => CreditedSoFar;
/** Adds a computed debit line to a running "debited so far" (several lines of one note may take from one bill line). */
export declare function addDebited(base: CreditedSoFar, take: {
    quantity: string | null;
    taxable: string;
    cgst: string;
    sgst: string;
    igst: string;
    cess: string;
}): CreditedSoFar;
/** Line number of each given source line (for the review snapshot's "bill line" column). */
export declare function lineNumbers(client: PoolClient, companyId: string, lineIds: string[]): Promise<Map<string, number>>;
