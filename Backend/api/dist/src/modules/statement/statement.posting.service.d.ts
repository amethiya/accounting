import { type PostPreview, type PostPreviewBody, type PostResult, type PostTxnsBody, type UnpostResult, type UnpostTxnsBody } from '@books/shared';
import type { PoolClient } from 'pg';
import type { Actor } from './statement.types.js';
import type { AdmissionVia } from '../../common/context.js';
/**
 * Statement posting (T-0803): assigned rows become payment and receipt
 * vouchers, one voucher per row, through the single posting path
 * (`accountingService.postVoucher`). Every function runs in the REQUEST's
 * transaction and never begins or commits, so an engine failure on row N rolls
 * back rows 1..N-1, the series counters and the batch record together (D2).
 */
/** The `source.type` the accounting registry maps to this module (D4). */
export declare const STATEMENT_VOUCHER_SOURCE = "statement_txn";
export declare const STATEMENT_MODULE = "statement";
/**
 * T-0803 D9 / T-1002 D8 (Q-REV-14 A): the practice posts statement rows
 * directly; the client only uploads. While the company's effective policy for
 * the gate type `statement_batch` is `practice` with an active managing
 * engagement, only a caller admitted via that firm may preview, post or unpost
 * (anyone else gets `REVIEW_PRACTICE_CONTROLLED`). Under internal or none the
 * route's own `accounting.*` key decides, unchanged. Every entry point calls it
 * first. Uploading, assigning and settling are not gated.
 */
export declare function assertStatementPostingAllowed(client: PoolClient, companyId: string, via: AdmissionVia | null): Promise<void>;
/**
 * T-1607 D8: a guard another module registers to veto rows from posting. It receives the not-yet-posted candidate
 * ids and returns the ids that must be skipped with the reason `reconciled` (banking registers one returning the
 * lines already in a live reconciliation match). Runs in the request transaction.
 */
export type TxnPostingGuard = (client: PoolClient, companyId: string, txnIds: string[]) => Promise<Set<string>>;
export declare function registerTxnPostingGuard(guard: TxnPostingGuard): void;
export declare function previewPost(client: PoolClient, companyId: string, actor: Actor, body: PostPreviewBody, via: AdmissionVia | null): Promise<PostPreview>;
export declare function postTxns(client: PoolClient, companyId: string, actor: Actor, idempotencyKey: string, body: PostTxnsBody, via: AdmissionVia | null): Promise<PostResult>;
export declare function unpostTxns(client: PoolClient, companyId: string, actor: Actor, body: UnpostTxnsBody, via: AdmissionVia | null): Promise<UnpostResult>;
