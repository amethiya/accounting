import { type PurchaseDocStatus, type PurchaseDocType, type SettlementBase, type SettlementBaseFilter } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * T-1402 data access for `purchase_documents`, `purchase_document_lines` and the read of
 * `purchase_attachments`: plain SQL through the caller's client, every statement filtering
 * `company_id` on top of forced RLS (HANDOFF section 9.8). No business logic. Only the purchase
 * module writes these tables (section 3.1). Column names come from the closed lists below, never
 * from input.
 */
export interface HeaderRow {
    id: string;
    docType: PurchaseDocType;
    status: PurchaseDocStatus;
    version: number;
    number: string | null;
    seriesKey: string | null;
    seriesSeq: string | null;
    financialYearId: string | null;
    date: string;
    dueDate: string | null;
    expectedDate: string | null;
    supplierId: string;
    supplierName: string;
    supplierGstin: string | null;
    supplierStateCode: string;
    supplierAddress: string | null;
    supplierBillNumber: string | null;
    supplierBillKey: string | null;
    supplierBillDate: string | null;
    supplierBillFyId: string | null;
    supplierBillTotal: string | null;
    recipientGstin: string | null;
    recipientStateCode: string | null;
    placeOfSupply: string;
    taxRegime: 'intra' | 'inter';
    pricesIncludeTax: boolean;
    roundOffEnabled: boolean;
    purchaseLedgerId: string | null;
    godownId: string | null;
    supplierReference: string | null;
    notes: string | null;
    terms: string | null;
    grossTotal: string;
    discountTotal: string;
    taxableTotal: string;
    cgstTotal: string;
    sgstTotal: string;
    igstTotal: string;
    cessTotal: string;
    rcmTaxTotal: string;
    itcTotal: string;
    costTaxTotal: string;
    roundOff: string;
    grandTotal: string;
    closedAt: string | null;
    closeReason: string | null;
    debitNoteKind: 'return' | 'adjustment' | null;
    originalBillId: string | null;
    reason: string | null;
    voucherId: string | null;
    idempotencyKey: string | null;
    idempotencyHash: string | null;
    createdBy: string;
    issuedAt: string | null;
    voidReason: string | null;
    createdAt: string;
}
export interface LineRow {
    id: string;
    documentId: string;
    lineNo: number;
    lineKind: 'quantity' | 'value';
    itemId: string;
    itemName: string;
    itemType: 'goods' | 'service';
    description: string | null;
    hsnCode: string | null;
    unit: string;
    godownId: string | null;
    quantity: string | null;
    rate: string | null;
    discountKind: 'percent' | 'amount' | null;
    discountValue: string | null;
    grossAmount: string;
    discountAmount: string;
    taxableAmount: string;
    taxRateId: string;
    taxRate: string;
    cessRate: string;
    cgstRate: string;
    sgstRate: string;
    igstRate: string;
    cgstAmount: string;
    sgstAmount: string;
    igstAmount: string;
    cessAmount: string;
    reverseCharge: boolean;
    itcEligibility: 'eligible' | 'ineligible' | 'reversal';
    itcAmount: string;
    costTaxAmount: string;
    stockUnitCost: string | null;
    lineTotal: string;
    sourceDocumentId: string | null;
    sourceLineId: string | null;
    /** Joined: the source document's type and number. */
    sourceDocType: PurchaseDocType | null;
    sourceNumber: string | null;
}
export type HeaderWrite = Partial<Omit<HeaderRow, 'id' | 'version' | 'createdAt'>> & {
    companyId?: never;
};
export declare function findHeader(client: PoolClient, companyId: string, id: string, forUpdate?: boolean): Promise<HeaderRow | null>;
export declare function findHeaders(client: PoolClient, companyId: string, ids: string[]): Promise<HeaderRow[]>;
export declare function insertHeader(client: PoolClient, companyId: string, values: HeaderWrite & {
    docType: PurchaseDocType;
    createdBy: string;
}): Promise<string>;
/** Updates the given columns and always bumps `version` and `updated_*`. Returns the new version. */
export declare function updateHeader(client: PoolClient, companyId: string, id: string, values: HeaderWrite, updatedBy: string): Promise<number>;
/** Posting stamps: status, number, voucher, issuer, approver, and the supplier bill's financial year (recomputed at post). */
export declare function markPosted(client: PoolClient, companyId: string, id: string, stamp: {
    number: string;
    seriesKey: string;
    seriesSeq: number;
    financialYearId: string;
    supplierBillFyId: string | null;
    voucherId: string;
    issuedBy: string;
    approvedBy: string;
    updatedBy: string;
}): Promise<number>;
export declare function markDiscarded(client: PoolClient, companyId: string, id: string, updatedBy: string): Promise<void>;
export declare function markVoided(client: PoolClient, companyId: string, id: string, userId: string, reason: string): Promise<void>;
export declare function findByIdempotencyKey(client: PoolClient, companyId: string, key: string): Promise<HeaderRow | null>;
/** Serialises same-key requests inside the transaction (the voucher engine's D18 pattern). */
export declare function lockIdempotencyKey(client: PoolClient, companyId: string, key: string): Promise<void>;
export declare function today(client: PoolClient): Promise<string>;
export interface LineWrite {
    lineNo: number;
    lineKind: 'quantity' | 'value';
    itemId: string;
    itemName: string;
    itemType: 'goods' | 'service';
    description: string | null;
    hsnCode: string | null;
    unit: string;
    godownId: string | null;
    quantity: string | null;
    rate: string | null;
    discountKind: 'percent' | 'amount' | null;
    discountValue: string | null;
    grossAmount: string;
    discountAmount: string;
    taxableAmount: string;
    taxRateId: string;
    taxRate: string;
    cessRate: string;
    cgstRate: string;
    sgstRate: string;
    igstRate: string;
    cgstAmount: string;
    sgstAmount: string;
    igstAmount: string;
    cessAmount: string;
    reverseCharge: boolean;
    itcEligibility: 'eligible' | 'ineligible' | 'reversal';
    itcAmount: string;
    costTaxAmount: string;
    stockUnitCost: string | null;
    lineTotal: string;
    sourceDocumentId: string | null;
    sourceLineId: string | null;
}
export declare function listLines(client: PoolClient, companyId: string, documentId: string): Promise<LineRow[]>;
export declare function deleteLines(client: PoolClient, companyId: string, documentId: string): Promise<void>;
export declare function insertLines(client: PoolClient, companyId: string, documentId: string, lines: LineWrite[]): Promise<void>;
export interface ListFilter {
    docType: PurchaseDocType;
    status?: PurchaseDocStatus | undefined;
    supplierId?: string | undefined;
    from?: string | undefined;
    to?: string | undefined;
    dueFrom?: string | undefined;
    dueTo?: string | undefined;
    overdue?: boolean | undefined;
    /** Debit notes only (T-1405). */
    kind?: 'return' | 'adjustment' | undefined;
    billId?: string | undefined;
    search?: string | undefined;
    /** Restricts to these ids (review-state filter). */
    onlyIds?: string[] | undefined;
    sort: 'date' | 'number' | 'grandTotal' | 'dueDate' | 'supplierBillDate' | 'expectedDate';
    order: 'asc' | 'desc';
    page: number;
    pageSize: number;
}
export declare function listHeaders(client: PoolClient, companyId: string, f: ListFilter): Promise<{
    rows: HeaderRow[];
    total: number;
}>;
export declare function listUserNames(client: PoolClient, ids: string[]): Promise<Map<string, string>>;
export interface AttachmentRow {
    id: string;
    documentId: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
    uploadedBy: string;
    createdAt: string;
}
/** D13: live attachments of the given documents (one query), oldest first. */
export declare function listAttachments(client: PoolClient, companyId: string, documentIds: string[]): Promise<AttachmentRow[]>;
export interface DuplicateBill {
    id: string;
    number: string | null;
    status: PurchaseDocStatus;
}
/**
 * D4: other bills of the supplier with the same supplier bill key in the same supplier-bill financial
 * year (`fyId` null matches a null year). `statuses` picks posted (blocking) or draft (warning).
 */
export declare function findDuplicateBills(client: PoolClient, companyId: string, q: {
    supplierId: string;
    fyId: string | null;
    key: string;
    excludeId: string;
    statuses: PurchaseDocStatus[];
}): Promise<DuplicateBill[]>;
/** D8: numbers of the debit notes on a bill that are not discarded or voided (null = still a draft). */
export declare function listLiveDebitNoteNumbers(client: PoolClient, companyId: string, billId: string): Promise<Array<string | null>>;
/** D12: does the party have any purchase document that is not discarded? */
export declare function partyHasDocuments(client: PoolClient, companyId: string, partyId: string): Promise<boolean>;
/** Document id -> number for the item ledger's label (stock source lookup). */
export declare function documentNumbers(client: PoolClient, companyId: string, docType: PurchaseDocType, ids: string[]): Promise<Map<string, string>>;
/**
 * T-1602 D1: settlement base figures of purchase bills (grand total, and the sum of posted debit notes
 * linked to each). `ids` returns any status; otherwise posted only. Read-only.
 */
export declare function listBillSettlementBases(client: PoolClient, companyId: string, f: SettlementBaseFilter): Promise<SettlementBase[]>;
