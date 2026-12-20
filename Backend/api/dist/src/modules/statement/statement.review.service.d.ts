import { type AssignTxnsBody, type BulkTxnResult, type ListStatementTxnsQuery, type StatementSummaryResponse, type StatementTxnFilter, type StatementTxnListResponse, type StatementTxnResponse, type UnassignTxnsBody, type UpdateStatementTxnBody } from '@books/shared';
import type { PoolClient } from 'pg';
import type { Actor } from './statement.types.js';
export declare function checkDateRange(filter: StatementTxnFilter, prefix: string): void;
export declare function listTxns(client: PoolClient, companyId: string, query: ListStatementTxnsQuery): Promise<StatementTxnListResponse>;
export declare function getTxn(client: PoolClient, companyId: string, id: string): Promise<StatementTxnResponse>;
export declare function getSummary(client: PoolClient, companyId: string, bankAccountId: string | undefined): Promise<StatementSummaryResponse>;
/** "Add against party". One transaction (the request's), all or nothing. */
export declare function assignTxns(client: PoolClient, companyId: string, actor: Actor, body: AssignTxnsBody): Promise<BulkTxnResult>;
export declare function unassignTxns(client: PoolClient, companyId: string, actor: Actor, body: UnassignTxnsBody): Promise<BulkTxnResult>;
/** PO-3: debit → purchase, credit → sales, overridable per row. */
export declare function updateTxnSide(client: PoolClient, companyId: string, actor: Actor, id: string, body: UpdateStatementTxnBody): Promise<StatementTxnResponse>;
export declare function clearDuplicate(client: PoolClient, companyId: string, actor: Actor, id: string): Promise<StatementTxnResponse>;
