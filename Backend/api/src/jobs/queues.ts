import { Queue } from 'bullmq';
import { Redis } from 'ioredis';

import { env } from '../config/env.js';
import type { AlertJobData } from '../modules/notifications/notifications.types.js';

/**
 * Single shared Redis connection for every BullMQ queue/worker in the process.
 * `maxRetriesPerRequest: null` is required by BullMQ's blocking commands
 * (https://docs.bullmq.io) — do not remove it.
 */
export const redisConnection = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
});

redisConnection.on('error', (err) => {
  // Redis being down is an expected, recoverable state in local dev (ioredis
  // keeps retrying on its own) — log it, don't crash the process over it.
  console.error('Redis connection error (jobs):', err.message);
});

export const QUEUE_NAMES = {
  parseStatement: 'parse-statement',
  mail: 'mail',
  salesRecurring: 'sales-recurring',
  extractReceipt: 'extract-receipt',
  expensesRecurring: 'expenses-recurring',
  fileRetention: 'file-retention',
  gst2bImport: 'gst-2b-import',
  notifications: 'notifications',
  firmTasks: 'firm-tasks',
  bookImport: 'book-import',
  backup: 'backup',
  billingRenewals: 'billing-renewals',
  whatsapp: 'whatsapp',
  partnerDomains: 'partner-domains',
  ai: 'ai',
} as const;

/**
 * BullMQ queue for statement parsing jobs (HANDOFF §6.4). Enqueued by
 * `modules/statement/statement.service.ts`, consumed by
 * `workers/parse-statement.worker.ts`.
 *
 * `removeOnComplete`/`removeOnFail` (M2-D11): a PDF password travels only in
 * the job payload, so a finished job must not linger in Redis.
 */
export const parseStatementQueue = new Queue(QUEUE_NAMES.parseStatement, {
  connection: redisConnection,
  defaultJobOptions: {
    // "Retries with exponential backoff (5 attempts, starting at 2s)" — HANDOFF §6.4.
    attempts: 5,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: true,
    removeOnFail: true,
  },
});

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

/** T-2601: the email copy of one person's alerts. Ids only: the worker reads and words them when it sends. */
export interface NotificationMailJobData {
  kind: 'notification';
  notificationIds: string[];
}

/** M23: an invoice shared by email. The message carries the link, so the worker sends it only while the link still works. */
export interface SalesShareMailJobData {
  kind: 'sales_share';
  companyId: string;
  shareId: string;
  message: MailJobMessage;
}

/** A forgotten password. Only the email as typed: the worker finds the account and makes the link, so no token waits here. */
export interface PasswordResetMailJobData {
  kind: 'password_reset';
  email: string;
}

/** What the mail worker delivers (T-0703 D8; T-1712 adds the payment reminder, M23 the shared invoice, T-2601 alerts). */
export type MailJobData = InvitationMailJobData | PaymentReminderMailJobData | SalesShareMailJobData | NotificationMailJobData | PasswordResetMailJobData;

/**
 * BullMQ queue for outgoing mail (T-0703 D8). The payload carries the rendered
 * message, which includes a one-time link, so it lives in Redis only until the
 * job finishes (`removeOnComplete` / `removeOnFail`, as M2-D11) and is never logged.
 */
export const mailQueue = new Queue<MailJobData>(QUEUE_NAMES.mail, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 5,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: true,
    removeOnFail: true,
  },
});

/**
 * BullMQ queue for the recurring-invoice scan (T-1306 D5). Only one job kind, `scan`: the repeatable
 * daily one (06:00 Asia/Kolkata) and one at start-up for catch-up. The payload is empty; nothing
 * about a company or an invoice travels through Redis.
 */
export const salesRecurringQueue = new Queue(QUEUE_NAMES.salesRecurring, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: true,
    removeOnFail: true,
  },
});

/** Payload of an `extract-receipt` job (T-1505 D2): ids only; nothing about the company or the file travels through Redis. */
export interface ExtractReceiptJobData {
  companyId: string;
  receiptId: string;
}

/**
 * BullMQ queue for receipt extraction (T-1505 D2). Enqueued after the upload commits and by the
 * start-up sweep; consumed only by `workers/extract-receipt.worker.ts`, the sole caller of `extractReceipt`.
 */
export const extractReceiptQueue = new Queue<ExtractReceiptJobData>(QUEUE_NAMES.extractReceipt, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 5,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: true,
    removeOnFail: true,
  },
});

/**
 * Queues one extraction job. The job id (`receipt:<id>:<round>`) makes a second enqueue of the same
 * round a no-op. Callers run it after the row is committed (`afterCommit`) or from the start-up sweep.
 */
export async function enqueueExtractReceipt(data: ExtractReceiptJobData, round: number | string): Promise<void> {
  await extractReceiptQueue.add('extract', data, { jobId: `receipt:${data.receiptId}:${round}` });
}

/**
 * BullMQ queue for the recurring-expense scan (T-1506 D5). Only one job kind, `scan`: the repeatable
 * daily one (06:10 Asia/Kolkata) and one at start-up for catch-up. The payload is empty; nothing about
 * a company or an expense travels through Redis.
 */
export const expensesRecurringQueue = new Queue(QUEUE_NAMES.expensesRecurring, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: true,
    removeOnFail: true,
  },
});

/**
 * BullMQ queue for the uploaded-file purge (T-4205 D5): the daily job (03:30 Asia/Kolkata) and one at
 * start-up. The payload only says what triggered the run; nothing about a company or a file travels through Redis.
 */
export const fileRetentionQueue = new Queue<{ trigger: 'schedule' | 'startup' }>(QUEUE_NAMES.fileRetention, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'exponential', delay: 5000 },
    removeOnComplete: true,
    removeOnFail: true,
  },
});

/** BullMQ queue for subscription renewals (T-2203): daily and once at start-up. Consumed by `workers/billing-renewals.worker.ts`. */
export const billingRenewalsQueue = new Queue<{ trigger: 'schedule' | 'startup' }>(QUEUE_NAMES.billingRenewals, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'exponential', delay: 5000 },
    removeOnComplete: true,
    removeOnFail: true,
  },
});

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
export const gst2bImportQueue = new Queue<Gst2bImportJobData>(QUEUE_NAMES.gst2bImport, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: true,
    removeOnFail: true,
  },
});

/** The job id (`gst2b:<id>:<round>`) makes a second enqueue of the same round a no-op. */
export async function enqueueGst2bImport(data: Gst2bImportJobData, round: number | string): Promise<void> {
  await gst2bImportQueue.add('import', data, { jobId: `gst2b:${data.uploadId}:${round}` });
}

/**
 * BullMQ queue for alerts (T-2601): one job per review or client-request event, and the daily due-date check (08:00
 * Asia/Kolkata). Payloads carry ids and codes only. Every alert has a dedupe key, so a retry never repeats one.
 */
export const notificationsQueue = new Queue<AlertJobData>(QUEUE_NAMES.notifications, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: true,
    removeOnFail: true,
  },
});
/**
 * BullMQ queue for repeating firm work (T-2602). One job kind, `scan`: the daily one (05:30 Asia/Kolkata) and one at
 * start-up for catch-up. The payload is empty; nothing about a firm or a client travels through Redis.
 */
export const firmTasksQueue = new Queue(QUEUE_NAMES.firmTasks, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: true,
    removeOnFail: true,
  },
});

/** Payload of a `book-import` job (T-2101): ids and the step only; nothing about the company or its books travels through Redis. */
export interface BookImportJobData {
  companyId: string;
  importId: string;
  step: 'read' | 'apply' | 'undo';
}

/**
 * BullMQ queue for book imports (T-2101). Enqueued after the request commits and by the start-up sweep; consumed only by
 * `workers/book-import.worker.ts`. Each step claims the import first, so a repeated job does nothing.
 */
export const bookImportQueue = new Queue<BookImportJobData>(QUEUE_NAMES.bookImport, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'exponential', delay: 3000 },
    removeOnComplete: true,
    removeOnFail: true,
  },
});

/** The job id (`books:<id>:<step>-<round>`) makes a second enqueue of the same round a no-op. */
export async function enqueueBookImport(data: BookImportJobData, round: number): Promise<void> {
  await bookImportQueue.add(data.step, data, { jobId: `books:${data.importId}:${data.step}-${round}` });
}

/** T-2105: the nightly encrypted backup. Tried again twice, half an hour apart, then left for the next night. */
export const BACKUP_SCHEDULER_ID = 'backup-nightly';
/** `check` = the name of a backup to read back in full; without it the job makes a new backup. */
export type BackupJobData = { byPerson?: boolean; check?: string };
export const backupQueue = new Queue<BackupJobData>(QUEUE_NAMES.backup, {
  connection: redisConnection,
  defaultJobOptions: { attempts: 3, backoff: { type: 'fixed', delay: 30 * 60_000 }, removeOnComplete: true, removeOnFail: true },
});

/** Bills by WhatsApp: deal with one message, or answer one person once their photos are in. Ids only. */
export type WhatsAppJobData = { kind: 'message'; messageId: string } | { kind: 'answer'; userId: string };
export const whatsappQueue = new Queue<WhatsAppJobData>(QUEUE_NAMES.whatsapp, {
  connection: redisConnection,
  defaultJobOptions: { attempts: 5, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: true, removeOnFail: true },
});

/** One answer for a run of photos: while one is waiting to go out, asking again changes nothing. */
const ANSWER_AFTER_MS = 15_000;
export async function enqueueWhatsApp(data: WhatsAppJobData): Promise<void> {
  if (data.kind === 'message') await whatsappQueue.add('message', data, { jobId: `message-${data.messageId}` });
  else await whatsappQueue.add('answer', data, { jobId: `answer-${data.userId}`, delay: ANSWER_AFTER_MS });
}
/** T-5601: the hourly look at partners' own web addresses. The payload is empty; a missed hour is made up by the next one. */
export const partnerDomainsQueue = new Queue(QUEUE_NAMES.partnerDomains, {
  connection: redisConnection,
  defaultJobOptions: { attempts: 1, removeOnComplete: true, removeOnFail: true },
});

/** M57: one question to the AI company. The id only: what is asked is read from the database when the job runs. */
export interface AiJobData {
  runId: string;
}
export const aiQueue = new Queue<AiJobData>(QUEUE_NAMES.ai, {
  connection: redisConnection,
  defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 4000 }, removeOnComplete: true, removeOnFail: true },
});
export async function enqueueAi(runId: string): Promise<void> {
  await aiQueue.add('ask', { runId }, { jobId: `ask-${runId}` });
}
