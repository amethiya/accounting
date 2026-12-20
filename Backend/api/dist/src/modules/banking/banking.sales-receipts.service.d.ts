import type { BankingDocumentDetail, BankingIssue, CreateSalesReceiptBody, Paginated, BankingDocumentSummary, SalesOpenInvoicesResponse, SalesReceiptDefaultsView, SalesReceiptListQuery, UpdateSalesReceiptBody } from '@books/shared';
import type { BankingCtx } from './banking.types.js';
/** The sales-only rules: a customer party (not a ledger), allocations to sales invoices only, fully allocated (no advances). */
export declare function assertSalesReceiptRules(ctx: BankingCtx, body: CreateSalesReceiptBody | Omit<UpdateSalesReceiptBody, 'expectedVersion'>): Promise<void>;
/** #10: cash and bank ledgers and the default receipt ledger (the banking defaults, trimmed to what the form needs). */
export declare function getDefaults(ctx: BankingCtx): Promise<SalesReceiptDefaultsView>;
/** #11: the customer's sales invoices with a balance above zero, oldest due first. */
export declare function getOpenInvoices(ctx: BankingCtx, partyId: string): Promise<SalesOpenInvoicesResponse>;
/** #12: the caller's own sales receipts. */
export declare function list(ctx: BankingCtx, query: SalesReceiptListQuery): Promise<Paginated<BankingDocumentSummary>>;
export declare function getDetail(ctx: BankingCtx, id: string): Promise<BankingDocumentDetail>;
/** #13: a draft with `origin: 'sales'`. A replay of the idempotency key returns the earlier document. */
export declare function create(ctx: BankingCtx, body: CreateSalesReceiptBody, idempotency: {
    key: string;
    hash: string;
} | undefined): Promise<{
    document: BankingDocumentDetail;
    warnings: BankingIssue[];
    replayed: boolean;
}>;
/** #14: replaces the caller's own draft at the version they saw (through the review composition, T-1605 D5). */
export declare function update(ctx: BankingCtx, id: string, body: UpdateSalesReceiptBody): Promise<{
    document: BankingDocumentDetail;
    warnings: BankingIssue[];
}>;
/** #14: discards the caller's own draft. */
export declare function discard(ctx: BankingCtx, id: string, expectedVersion: number): Promise<BankingDocumentDetail>;
