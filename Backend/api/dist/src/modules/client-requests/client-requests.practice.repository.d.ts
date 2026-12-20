import type { ClientRequestLinkSummary } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * T-1803 - SQL only (HANDOFF section 3.1). Every statement is scoped to the verified firm (`ca_firm_id`) and to its
 * actively engaged clients, on top of the RLS firm branch. Reads only; the tables belong to this module.
 */
export interface PracticeScope {
    firmId: string;
    userId: string;
    /** True when the caller lacks firm-wide reach: only the clients they are assigned to (T-1101 staff rule). */
    staffOnly: boolean;
    /** Link types the caller's firm role may see (T-1801 D6). */
    visibleLinkTypes: string[];
}
export interface PracticeListFilter {
    statuses: string[];
    kinds?: string[];
    waitingOn?: 'client' | 'practice';
    companyId?: string;
    overdue?: boolean;
    search?: string;
}
export type PracticeSortKey = 'lastActivity:desc' | 'dueOn:asc' | 'createdAt:desc';
export interface PracticeRequestDbRow {
    id: string;
    company_id: string;
    company_name: string;
    seq: number;
    kind: 'query' | 'document' | 'question';
    status: 'open' | 'resolved' | 'cancelled';
    waiting_on: 'client' | 'practice';
    raised_side: 'client' | 'practice';
    ca_firm_id: string;
    title: string;
    priority: 'normal' | 'high';
    due_on: string | null;
    overdue: boolean;
    period_label: string | null;
    link_type: string | null;
    link_id: string | null;
    linked_summary: ClientRequestLinkSummary | null;
    last_message_at: Date;
    shared_message_count: number;
    file_count: number;
    version: number;
    created_by: string;
    created_at: Date;
}
export declare function list(client: PoolClient, s: PracticeScope, f: PracticeListFilter, sort: PracticeSortKey, page: number, pageSize: number): Promise<{
    rows: PracticeRequestDbRow[];
    total: number;
}>;
export declare function summary(client: PoolClient, s: PracticeScope): Promise<{
    waitingOnPractice: number;
    waitingOnClient: number;
    overdue: number;
    resolvedLast7: number;
}>;
export declare function clients(client: PoolClient, s: PracticeScope, limit: number): Promise<{
    companyId: string;
    name: string;
    waitingOnPractice: number;
    waitingOnClient: number;
}[]>;
