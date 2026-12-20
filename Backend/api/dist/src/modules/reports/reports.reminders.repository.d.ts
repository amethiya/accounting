import type { ReminderSnapshot, ReminderStatus } from '@books/shared';
import type { PoolClient } from 'pg';
/**
 * `payment_reminders` SQL (T-1712 D5). Every statement carries an explicit company on top of forced RLS. Rows are
 * inserted and their delivery status moves `queued` -> `sent` | `failed`; nothing else is ever updated and nothing
 * is ever deleted (a correspondence record).
 */
export interface ReminderRow {
    id: string;
    companyId: string;
    partyId: string;
    recipients: string[];
    subject: string;
    body: string;
    includeOpenItems: boolean;
    openItemsSnapshot: ReminderSnapshot | null;
    totalDue: string;
    status: ReminderStatus;
    failureCode: string | null;
    createdBy: string;
    createdAt: Date;
    sentAt: Date | null;
}
export interface InsertReminder {
    companyId: string;
    partyId: string;
    recipients: string[];
    subject: string;
    body: string;
    includeOpenItems: boolean;
    openItemsSnapshot: ReminderSnapshot | null;
    totalDue: string;
    createdBy: string;
}
export declare function insert(client: PoolClient, input: InsertReminder): Promise<ReminderRow>;
export declare function findById(client: PoolClient, companyId: string, id: string): Promise<ReminderRow | null>;
export interface ReminderFilter {
    partyId?: string | undefined;
    status?: ReminderStatus | undefined;
    /** Inclusive IST calendar dates. */
    from?: string | undefined;
    to?: string | undefined;
}
export declare function list(client: PoolClient, companyId: string, filter: ReminderFilter, page: number, pageSize: number): Promise<{
    rows: ReminderRow[];
    total: number;
}>;
/** The latest reminder that was actually sent to the party (D10, preview). */
export declare function lastSentAt(client: PoolClient, companyId: string, partyId: string): Promise<Date | null>;
/** D6: the latest queued or sent reminder of the party created on the IST date `today` (failed ones do not count). */
export declare function latestActiveOn(client: PoolClient, companyId: string, partyId: string, today: string): Promise<Date | null>;
/** D6: how many reminders the company queued in the last hour, and the oldest of them (for the retry hint). */
export declare function hourlyUsage(client: PoolClient, companyId: string): Promise<{
    count: number;
    oldest: Date | null;
}>;
/** D10: the latest `sent` time per party, for the party rows of the receivables report. */
export declare function lastSentByParty(client: PoolClient, companyId: string, partyIds: string[]): Promise<Map<string, Date>>;
/** Worker: only a `queued` row moves. Returns whether this call moved it. */
export declare function markSent(client: PoolClient, companyId: string, id: string): Promise<boolean>;
export declare function markFailed(client: PoolClient, companyId: string, id: string, failureCode: string): Promise<boolean>;
export interface TemplateRow {
    locale: 'en' | 'hi';
    subject: string;
    body: string;
    updatedAt: Date;
}
export declare function findTemplate(client: PoolClient, companyId: string, locale: string): Promise<TemplateRow | null>;
export declare function upsertTemplate(client: PoolClient, companyId: string, userId: string, input: {
    locale: string;
    subject: string;
    body: string;
}): Promise<TemplateRow>;
/** Back to the built-in default: the company's own text is removed (a template is configuration, not correspondence). */
export declare function deleteTemplate(client: PoolClient, companyId: string, locale: string): Promise<boolean>;
