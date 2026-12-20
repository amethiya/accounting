import { type Paginated } from '@books/shared';
import type { Readable } from 'node:stream';
import type { PoolClient } from 'pg';
import type { ListStatementUploadsQuery, RetryStatementUploadBody, StatementUploadAccepted, StatementUploadResponse, SubmitColumnMappingBody } from './statement.schema.js';
import { type Actor } from './statement.types.js';
export declare function listUploads(client: PoolClient, companyId: string, query: ListStatementUploadsQuery): Promise<Paginated<StatementUploadResponse>>;
/** The polling endpoint (M2-D8). Also returns the remembered mapping so the mapping form can prefill. */
export declare function getUpload(client: PoolClient, companyId: string, id: string): Promise<StatementUploadResponse>;
interface UploadFileInput {
    filename: string;
    stream: Readable;
    /** Whether the multipart parser cut the file off at its size limit. */
    isTruncated: () => boolean;
}
/** What `uploadStatement` hands the controller: the 202 body plus the key it may have to clean up. */
export interface UploadOutcome {
    accepted: StatementUploadAccepted;
    fileKey: string;
}
/**
 * The upload succeeded inside the service but the request then failed (for
 * example a stray multipart part after the file): the request transaction
 * rolls back, so remove the stored file and the queued job with it.
 */
export declare function abandonUpload(outcome: UploadOutcome): Promise<void>;
export declare function uploadStatement(client: PoolClient, companyId: string, actor: Actor, rawFields: Record<string, string>, file: UploadFileInput): Promise<UploadOutcome>;
export declare function retryUpload(client: PoolClient, companyId: string, actor: Actor, id: string, body: RetryStatementUploadBody): Promise<StatementUploadAccepted>;
export declare function submitColumnMapping(client: PoolClient, companyId: string, actor: Actor, id: string, body: SubmitColumnMappingBody): Promise<StatementUploadAccepted>;
export declare function discardUpload(client: PoolClient, companyId: string, actor: Actor, id: string): Promise<StatementUploadResponse>;
/** A statement line as bank reconciliation reads it (D2). `amount` is signed, credit minus debit: money in is positive. */
export interface ReconStatementLine {
    txnId: string;
    bankAccountId: string;
    date: string;
    narration: string;
    reference: string | null;
    amount: string;
    runningBalance: string | null;
    uploadId: string;
    seq: number;
    channel: string;
    voucherId: string | null;
}
/**
 * T-1607 D2: the visible, non-duplicate lines of a bank account, for reconciliation. Read-only, company-filtered.
 * `txnIds` restricts to those lines (a hidden or duplicate id is simply absent); `lock` takes row locks (`FOR UPDATE`),
 * which serialises with statement posting, so a line cannot be posted and matched at the same moment.
 */
export declare function listTxnsForReconciliation(client: PoolClient, companyId: string, bankAccountId: string, opts?: {
    to?: string;
    from?: string;
    txnIds?: string[];
    limit?: number;
    lock?: boolean;
}): Promise<ReconStatementLine[]>;
/** T-1607 D2: the bank's closing balance as of a date (running balance of the last visible line), or null. */
export declare function getStatementClosing(client: PoolClient, companyId: string, bankAccountId: string, asOf: string): Promise<string | null>;
/** T-1607: the date of the latest visible line per bank account. */
export declare function getLatestStatementDates(client: PoolClient, companyId: string, bankAccountIds: string[]): Promise<Map<string, string>>;
/** T-1607 D9: one visible, non-duplicate line by id, whatever its bank account; `lock` takes the row lock (serialises with statement posting). */
export declare function getTxnForReconciliation(client: PoolClient, companyId: string, txnId: string, lock?: boolean): Promise<ReconStatementLine | null>;
export {};
