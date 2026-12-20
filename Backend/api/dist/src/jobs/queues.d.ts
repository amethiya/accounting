import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
/**
 * Single shared Redis connection for every BullMQ queue/worker in the process.
 * `maxRetriesPerRequest: null` is required by BullMQ's blocking commands
 * (https://docs.bullmq.io) — do not remove it.
 */
export declare const redisConnection: Redis;
export declare const QUEUE_NAMES: {
    readonly parseStatement: "parse-statement";
    readonly mail: "mail";
    readonly salesRecurring: "sales-recurring";
    readonly extractReceipt: "extract-receipt";
    readonly expensesRecurring: "expenses-recurring";
    readonly fileRetention: "file-retention";
    readonly gst2bImport: "gst-2b-import";
};
/**
 * BullMQ queue for statement parsing jobs (HANDOFF §6.4). Enqueued by
 * `modules/statement/statement.service.ts`, consumed by
 * `workers/parse-statement.worker.ts`.
 *
 * `removeOnComplete`/`removeOnFail` (M2-D11): a PDF password travels only in
 * the job payload, so a finished job must not linger in Redis.
 */
export declare const parseStatementQueue: Queue<any, any, string, any, any, string>;
/** The message the mail worker hands to the transport (rendered when the job is enqueued). */
export interface MailJobMessage {
    to: string;
    subject: string;
    text: string;
    html?: string;
    replyTo?: string;
    fromName?: string;
}
export interface InvitationMailJobData {
    kind: 'invitation';
    invitationId: string;
    /** SHA-256 of the token the message carries: the worker drops the job unless the invitation still holds exactly this hash. */
    tokenHash: string;
    message: MailJobMessage;
}
/** T-1712 D6: a payment reminder. Ids only plus the rendered message; the worker re-reads the row and sends only a `queued` one. */
export interface PaymentReminderMailJobData {
    kind: 'payment_reminder';
    companyId: string;
    reminderId: string;
    message: MailJobMessage;
}
/** What the mail worker delivers (T-0703 D8; T-1712 adds the payment reminder). */
export type MailJobData = InvitationMailJobData | PaymentReminderMailJobData;
/**
 * BullMQ queue for outgoing mail (T-0703 D8). The payload carries the rendered
 * message, which includes a one-time link, so it lives in Redis only until the
 * job finishes (`removeOnComplete` / `removeOnFail`, as M2-D11) and is never logged.
 */
export declare const mailQueue: Queue<MailJobData, any, string, MailJobData, any, string>;
/**
 * BullMQ queue for the recurring-invoice scan (T-1306 D5). Only one job kind, `scan`: the repeatable
 * daily one (06:00 Asia/Kolkata) and one at start-up for catch-up. The payload is empty; nothing
 * about a company or an invoice travels through Redis.
 */
export declare const salesRecurringQueue: Queue<any, any, string, any, any, string>;
/** Payload of an `extract-receipt` job (T-1505 D2): ids only; nothing about the company or the file travels through Redis. */
export interface ExtractReceiptJobData {
    companyId: string;
    receiptId: string;
}
/**
 * BullMQ queue for receipt extraction (T-1505 D2). Enqueued after the upload commits and by the
 * start-up sweep; consumed only by `workers/extract-receipt.worker.ts`, the sole caller of `extractReceipt`.
 */
export declare const extractReceiptQueue: Queue<ExtractReceiptJobData, any, string, ExtractReceiptJobData, any, string>;
/**
 * Queues one extraction job. The job id (`receipt:<id>:<round>`) makes a second enqueue of the same
 * round a no-op. Callers run it after the row is committed (`afterCommit`) or from the start-up sweep.
 */
export declare function enqueueExtractReceipt(data: ExtractReceiptJobData, round: number | string): Promise<void>;
/**
 * BullMQ queue for the recurring-expense scan (T-1506 D5). Only one job kind, `scan`: the repeatable
 * daily one (06:10 Asia/Kolkata) and one at start-up for catch-up. The payload is empty; nothing about
 * a company or an expense travels through Redis.
 */
export declare const expensesRecurringQueue: Queue<any, any, string, any, any, string>;
/**
 * BullMQ queue for the uploaded-file purge (T-4205 D5): the daily job (03:30 Asia/Kolkata) and one at
 * start-up. The payload only says what triggered the run; nothing about a company or a file travels through Redis.
 */
export declare const fileRetentionQueue: Queue<{
    trigger: "schedule" | "startup";
}, any, string, {
    trigger: "schedule" | "startup";
}, any, string>;
/** Payload of a `gst-2b-import` job (T-1905 D2): ids only; nothing about the company or the file travels through Redis. */
export interface Gst2bImportJobData {
    companyId: string;
    uploadId: string;
}
/**
 * BullMQ queue for GSTR-2B imports (T-1905 D2). Enqueued after the upload (or retry) commits and by the start-up
 * sweep; consumed only by `workers/gst-2b-import.worker.ts`, the sole caller of `extractGstr2b` (HANDOFF 9.15).
 * Three attempts with backoff, then the upload is marked `failed`.
 */
export declare const gst2bImportQueue: Queue<Gst2bImportJobData, any, string, Gst2bImportJobData, any, string>;
/** The job id (`gst2b:<id>:<round>`) makes a second enqueue of the same round a no-op. */
export declare function enqueueGst2bImport(data: Gst2bImportJobData, round: number | string): Promise<void>;
