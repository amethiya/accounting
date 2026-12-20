import type { BankingDocType, ReconMatchMethod } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * T-1607: data access for the reconciliation tables (`bank_recon_matches`, `bank_recon_match_entries`, T-1601) and the
 * banking document columns reconciliation reads. Every statement is scoped by `company_id`. Never DELETEs: an undo is an
 * UPDATE (BKS01 guards the tables). Business rules live in the services. Vouchers and statement lines are read through
 * the accounting and statement SERVICES, never here.
 */
/** One live entry of a live match, with its match header. */
export interface LiveEntryRow {
    matchId: string;
    bankAccountId: string;
    method: ReconMatchMethod;
    clearedOn: string;
    createdBy: string;
    createdAt: string;
    kind: 'book' | 'statement';
    voucherId: string | null;
    txnId: string | null;
    /** Signed snapshot, money in positive. */
    amount: string;
}
/** Serialises reconciliation writes on one bank account (D5): the lock is held to the end of the transaction. */
export declare function lockAccount(client: PoolClient, companyId: string, bankAccountId: string): Promise<void>;
/** Every live entry of the account's live matches. */
export declare function listLiveEntries(client: PoolClient, companyId: string, bankAccountId: string): Promise<LiveEntryRow[]>;
/**
 * Live entries of the live matches that cover a banking CHEQUE document's voucher (any account): what the cheque register
 * needs to decide whether a match has gone stale. Narrower than every match of the company, which keeps the register cheap.
 */
export declare function listLiveChequeMatchEntries(client: PoolClient, companyId: string): Promise<LiveEntryRow[]>;
/** Of these statement lines, the ones in a live explicit match (the statement posting guard, D8). */
export declare function listLiveMatchedTxnIds(client: PoolClient, companyId: string, txnIds: string[]): Promise<string[]>;
export interface NewMatch {
    bankAccountId: string;
    method: ReconMatchMethod;
    clearedOn: string;
    bookTotal: string;
    statementTotal: string | null;
    createdBy: string;
}
export interface NewMatchEntry {
    kind: 'book' | 'statement';
    voucherId: string | null;
    txnId: string | null;
    amount: string;
}
/** One match with its entries, written together. Totals are checked by the table (book = statement unless `manual_date`). */
export declare function insertMatch(client: PoolClient, companyId: string, m: NewMatch, entries: NewMatchEntry[]): Promise<string>;
/** The latest `cleared_on` of each account's live matches. */
export declare function listLastClearedOn(client: PoolClient, companyId: string, bankAccountIds: string[]): Promise<Map<string, string>>;
/** Banking documents reached through a voucher (the voucher itself or a bounce voucher): what a book entry shows. */
export interface VoucherDocumentRow {
    voucherId: string;
    documentId: string;
    docType: BankingDocType;
    chequeNumber: string | null;
    instrumentReference: string | null;
}
export declare function listDocumentsByVoucherIds(client: PoolClient, companyId: string, voucherIds: string[]): Promise<VoucherDocumentRow[]>;
/** A draft or posted banking document already created from this statement line (a second one would book the money twice). */
export declare function findOpenDocumentForTxn(client: PoolClient, companyId: string, txnId: string): Promise<string | null>;
/** One match of this account by id (any status), locked for the undo. */
export declare function findMatchForUpdate(client: PoolClient, companyId: string, bankAccountId: string, matchId: string): Promise<{
    id: string;
    status: string;
    method: ReconMatchMethod;
    clearedOn: string;
} | null>;
/** Undo: the match becomes `undone` and its entries stop being live (an UPDATE; nothing is deleted). */
export declare function markUndone(client: PoolClient, companyId: string, matchId: string, userId: string, reason: string | null): Promise<void>;
