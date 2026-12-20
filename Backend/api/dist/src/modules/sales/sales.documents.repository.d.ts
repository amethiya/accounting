import { type SalesDocStatus, type SalesDocType, type SettlementBase, type SettlementBaseFilter } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * T-1302 data access for `sales_documents` and `sales_document_lines`: plain SQL through
 * the caller's client, every statement filtering `company_id` on top of forced RLS
 * (HANDOFF section 9.8). No business logic. Only the sales module writes these tables
 * (section 3.1). Column names come from the closed lists below, never from input.
 */
export interface HeaderRow {
    id: string;
    docType: SalesDocType;
    status: SalesDocStatus;
    version: number;
    number: string | null;
    seriesKey: string | null;
    seriesSeq: string | null;
    financialYearId: string | null;
    date: string;
    dueDate: string | null;
    validUntil: string | null;
    customerId: string;
    customerName: string;
    customerGstin: string | null;
    customerStateCode: string;
    billingAddress: string | null;
    shipToName: string | null;
    shipToAddress: string | null;
    shipToStateCode: string | null;
    placeOfSupply: string;
    supplierStateCode: string | null;
    supplierGstin: string | null;
    taxRegime: 'intra' | 'inter';
    pricesIncludeTax: boolean;
    salesLedgerId: string | null;
    godownId: string | null;
    customerReference: string | null;
    customerReferenceDate: string | null;
    notes: string | null;
    terms: string | null;
    grossTotal: string;
    discountTotal: string;
    taxableTotal: string;
    cgstTotal: string;
    sgstTotal: string;
    igstTotal: string;
    cessTotal: string;
    roundOff: string;
    grandTotal: string;
    quotationOutcome: 'open' | 'accepted' | 'declined' | null;
    closedAt: string | null;
    closeReason: string | null;
    creditNoteKind: 'return' | 'adjustment' | null;
    originalInvoiceId: string | null;
    reason: string | null;
    recurringProfileId: string | null;
    recurringOccurrence: string | null;
    copiedFromId: string | null;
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
    lineTotal: string;
    sourceDocumentId: string | null;
    sourceLineId: string | null;
    /** Joined: the source document's type and number. */
    sourceDocType: SalesDocType | null;
    sourceNumber: string | null;
}
export type HeaderWrite = Partial<Omit<HeaderRow, 'id' | 'version' | 'createdAt'>> & {
    companyId?: never;
};
export declare function findHeader(client: PoolClient, companyId: string, id: string, forUpdate?: boolean): Promise<HeaderRow | null>;
export declare function findHeaders(client: PoolClient, companyId: string, ids: string[]): Promise<HeaderRow[]>;
export declare function insertHeader(client: PoolClient, companyId: string, values: HeaderWrite & {
    docType: SalesDocType;
    createdBy: string;
}): Promise<string>;
/** Updates the given columns and always bumps `version` and `updated_*`. Returns the new version. */
export declare function updateHeader(client: PoolClient, companyId: string, id: string, values: HeaderWrite, updatedBy: string): Promise<number>;
/** Posting stamps: status, voucher, issuer, approver. */
export declare function markPosted(client: PoolClient, companyId: string, id: string, stamp: {
    number: string;
    seriesKey: string;
    seriesSeq: number;
    financialYearId: string;
    voucherId: string;
    issuedBy: string;
    approvedBy: string;
    updatedBy: string;
}): Promise<number>;
/** Number stamps taken at submit (T-1303 D2): the document stays a draft. */
export declare function markNumbered(client: PoolClient, companyId: string, id: string, stamp: {
    number: string;
    seriesKey: string;
    seriesSeq: number;
    financialYearId: string;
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
    lineTotal: string;
    sourceDocumentId: string | null;
    sourceLineId: string | null;
}
export declare function listLines(client: PoolClient, companyId: string, documentId: string): Promise<LineRow[]>;
export declare function deleteLines(client: PoolClient, companyId: string, documentId: string): Promise<void>;
export declare function insertLines(client: PoolClient, companyId: string, documentId: string, lines: LineWrite[]): Promise<void>;
export interface ListFilter {
    docType: SalesDocType;
    status?: SalesDocStatus | undefined;
    customerId?: string | undefined;
    from?: string | undefined;
    to?: string | undefined;
    dueFrom?: string | undefined;
    dueTo?: string | undefined;
    overdue?: boolean | undefined;
    recurringProfileId?: string | undefined;
    /** Credit notes only (T-1305). */
    kind?: 'return' | 'adjustment' | undefined;
    invoiceId?: string | undefined;
    search?: string | undefined;
    /** Restricts to these ids (review-state filter). */
    onlyIds?: string[] | undefined;
    sort: 'date' | 'number' | 'grandTotal' | 'dueDate';
    order: 'asc' | 'desc';
    page: number;
    pageSize: number;
}
export declare function listHeaders(client: PoolClient, companyId: string, f: ListFilter): Promise<{
    rows: HeaderRow[];
    total: number;
}>;
export declare function listUserNames(client: PoolClient, ids: string[]): Promise<Map<string, string>>;
/** Credit notes on an invoice that are not discarded or voided (D8). */
export declare function countLiveCreditNotes(client: PoolClient, companyId: string, invoiceId: string): Promise<number>;
/** D15: does the party have any sales document that is not discarded? */
export declare function partyHasDocuments(client: PoolClient, companyId: string, partyId: string): Promise<boolean>;
/** Document id -> number for the item ledger's label (stock source lookup). */
export declare function documentNumbers(client: PoolClient, companyId: string, docType: SalesDocType, ids: string[]): Promise<Map<string, string>>;
/**
 * T-1602 D1: settlement base figures of sales invoices (grand total, and the sum of posted credit notes
 * linked to each). `ids` returns any status; otherwise posted only. Read-only; banking combines these with
 * its own allocation sums.
 */
export declare function listInvoiceSettlementBases(client: PoolClient, companyId: string, f: SettlementBaseFilter): Promise<SettlementBase[]>;
