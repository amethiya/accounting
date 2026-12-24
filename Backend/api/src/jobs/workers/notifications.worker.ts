import { Worker } from 'bullmq';

import { pool } from '../../db/client.js';
import { sendPushes } from '../../lib/phone-push.js';
import { onClientRequestEvent } from '../../modules/client-requests/client-requests.events.js';
import { onPortalEvent } from '../../modules/customer-portal/customer-portal.events.js';
import { hourIst } from '../../modules/notifications/notifications.dates.js';
import * as notifications from '../../modules/notifications/notifications.service.js';
import type { AlertJobData } from '../../modules/notifications/notifications.types.js';
import { onReviewEvent } from '../../modules/review/review.hooks.js';
import { signOffEvents } from '../../modules/sign-offs/sign-offs.events.js';
import { mailQueue, notificationsQueue, QUEUE_NAMES, redisConnection } from '../queues.js';

/**
 * Alerts worker (T-2601). It listens to the review and client-request events (announced only after COMMIT), queues one job
 * per event, and runs the due-date check every morning at 08:00 Asia/Kolkata. Jobs carry ids and codes only.
 */
const SCHEDULER_ID = 'notifications-due-daily';
const DUE_HOUR = 8;

/**
 * Not awaited: with Redis down `add` waits for it to come back, and an approval must never hang on its own alert.
 * An alert lost that way is only a missed nudge; the lists and badges read the database.
 */
function enqueue(data: AlertJobData): void {
  notificationsQueue.add(data.kind, data).catch((err: unknown) => {
    console.error(`notifications: could not queue a ${data.kind} job: ${err instanceof Error ? err.name : 'error'}`);
  });
}

async function registerSchedule(): Promise<void> {
  await notificationsQueue.upsertJobScheduler(SCHEDULER_ID, { pattern: `0 0 ${DUE_HOUR} * * *`, tz: 'Asia/Kolkata' }, { name: 'due_scan', data: { kind: 'due_scan' } });
  // Catch-up after the process was off, but never before the morning run: nobody wants mail at 3 am.
  if (hourIst() >= DUE_HOUR) await notificationsQueue.add('due_scan', { kind: 'due_scan' });
}

async function process(data: AlertJobData): Promise<void> {
  const { stored, failed } = await notifications.runJob(pool, data);
  // Also picks up anything left behind by an earlier crash: only rows still waiting are ever sent.
  for (const ids of await notifications.pendingEmails(pool)) await mailQueue.add('notification', { kind: 'notification', notificationIds: ids });
  // Last, so a push service that is down never holds back an email. What was not sent goes out with the retry or the next job.
  await notifications.deliverPushes(pool, sendPushes);
  if (data.kind === 'due_scan') console.warn(`notifications due check: ${JSON.stringify({ stored, failed })}`);
}

export function startNotificationsWorker(): Worker<AlertJobData> {
  const worker = new Worker<AlertJobData>(QUEUE_NAMES.notifications, (job) => process(job.data), { connection: redisConnection });
  worker.on('failed', (job, err) => {
    console.error(`notifications job ${job?.id ?? '?'} failed: ${err.name}`);
  });
  onReviewEvent((event) => enqueue({ kind: 'review', event }));
  onClientRequestEvent((event) => enqueue({ kind: 'request', event, at: new Date().toISOString() }));
  onPortalEvent((event) => enqueue({ kind: 'papers', event, at: new Date().toISOString() }));
  signOffEvents.on((event) => enqueue({ kind: 'sign_off', event }));
  void registerSchedule().catch((err: unknown) => {
    console.error(`notifications: could not register the schedule: ${err instanceof Error ? err.name : 'error'}`);
  });
  return worker;
}
