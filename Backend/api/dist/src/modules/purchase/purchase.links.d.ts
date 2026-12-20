import type { PurchaseDocStatus, PurchaseDocType, PurchaseIssue } from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';
import type { PurchaseCtx } from './purchase.types.js';
/**
 * T-1402 D9: links between purchase documents (purchase order -> bill -> debit note). Used by the
 * bill service now and by T-1404 and T-1405 later. Quantities are decimal.js, never numbers
 * (HANDOFF section 9.7). Every query filters `company_id`.
 */
/** Which document types a line may be converted into, per source type. */
export declare const ALLOWED_TARGETS: Readonly<Record<PurchaseDocType, readonly PurchaseDocType[]>>;
export interface SourceLineRow {
    lineId: string;
    documentId: string;
    docType: PurchaseDocType;
    status: PurchaseDocStatus;
    number: string | null;
    supplierId: string;
    itemId: string;
    quantity: string | null;
    taxableAmount: string;
}
export declare function findSourceLines(client: PoolClient, companyId: string, lineIds: string[]): Promise<Map<string, SourceLineRow>>;
export interface Remaining {
    quantity: Decimal | null;
    taxable: Decimal;
}
/**
 * Source quantity minus the quantity of every line that references it from a document that is
 * not discarded or voided (drafts count, so two drafts cannot both take the same quantity).
 * `excludeDocumentId` leaves out the document being checked. `finalOnly` counts only issued and
 * posted documents: the check that blocks a submit, post or issue must let the first of two
 * competing drafts win (the sources are locked, so the loser sees the winner as final), while
 * the draft warning still counts drafts.
 */
export declare function remainingForSourceLines(client: PoolClient, companyId: string, sourceLineIds: string[], opts?: {
    excludeDocumentId?: string;
    finalOnly?: boolean;
}): Promise<Map<string, Remaining>>;
/** Locks the given source documents FOR UPDATE in ascending id order (deadlock-free), before a remaining check. */
export declare function lockSourceDocuments(client: PoolClient, companyId: string, documentIds: string[]): Promise<void>;
export interface LineLink {
    lineNo: number;
    sourceLineId: string | null | undefined;
    itemId: string;
}
/**
 * Save-time check of a document's links: the pair is allowed, the source is convertible and of
 * the same supplier, and the source line is for the same item. Returns the source rows by line id.
 */
export declare function resolveSources(ctx: PurchaseCtx, targetType: PurchaseDocType, supplierId: string, lines: LineLink[]): Promise<Map<string, SourceLineRow>>;
/**
 * The remaining-quantity check for a document's linked lines. Returns one issue per line that
 * exceeds what is left on its source. The caller decides blocking (post, issue) or warning (a draft).
 */
export declare function conversionIssues(ctx: PurchaseCtx, documentId: string, lines: Array<{
    lineNo: number;
    quantity: string | null;
    sourceLineId: string | null;
}>, opts?: {
    finalOnly?: boolean;
}): Promise<PurchaseIssue[]>;
export interface DocumentLinks {
    sources: Array<{
        id: string;
        docType: PurchaseDocType;
        number: string | null;
    }>;
    targets: Array<{
        id: string;
        docType: PurchaseDocType;
        number: string | null;
        status: PurchaseDocStatus;
    }>;
}
/** The documents this one was made from and the documents made from it (line links, and debit notes by `original_bill_id`). */
export declare function linksFor(client: PoolClient, companyId: string, documentId: string): Promise<DocumentLinks>;
/** Per source line: the quantity and taxable amount already taken by live documents, split by the taking document's type. */
export declare function consumptionByType(client: PoolClient, companyId: string, sourceLineIds: string[]): Promise<Map<string, Map<PurchaseDocType, {
    quantity: Decimal;
    taxable: Decimal;
    postedQuantity: Decimal;
}>>>;
