import { Worker, type Job } from 'bullmq';

import { pool } from '../../db/client.js';
import { getMailer } from '../../lib/mailer.js';
import { sendPasswordReset } from '../../modules/auth/auth.password-reset.js';
import { deliverEmail, markEmailFailed } from '../../modules/notifications/notifications.service.js';
import { markReminderFailed, markReminderSent, shouldDeliverReminder } from '../../modules/reports/reports.reminders.public.js';
import { shouldDeliverShare } from '../../modules/sales/share/sales.share.public.js';
import { shouldDeliverInvitation } from '../../modules/users/users.invitations.public.js';
import { QUEUE_NAMES, redisConnection, type MailJobData } from '../queues.js';

/**
 * Mail worker (T-0703 D8). The invitation is re-read before anything is
 * written: the message goes out only if the invitation is still `pending`, not
 * expired, and still holds exactly the token hash the job was rendered for.
 * That covers a request that rolled back after enqueueing and a resend that has
 * already rotated the token (the old link is dead, so its mail must not go out).
 *
 * A payment reminder (T-1712) is re-read the same way: only a `queued` row is sent.
 *
 * Nothing about the job (recipient, subject, body, hash) is ever logged.
 */
async function processMailJob(job: Job<MailJobData>): Promise<void> {
  const data = job.data;
  if (data.kind === 'payment_reminder') {
    // T-1712 D6: only a still-`queued` row is sent; then it is marked `sent` (and audited as its creator).
    if (!(await shouldDeliverReminder(data.companyId, data.reminderId))) return;
    await getMailer().send(data.message);
    await markReminderSent(data.companyId, data.reminderId);
    return;
  }
  if (data.kind === 'notification') {
    // T-2601: only alerts still waiting are sent, worded from the rows now.
    await deliverEmail(pool, data.notificationIds, (message) => getMailer().send(message));
    return;
  }
  if (data.kind === 'sales_share') {
    // M23: nothing goes out for a link that was switched off (or never committed).
    if (!(await shouldDeliverShare(data.companyId, data.shareId))) return;
    await getMailer().send(data.message);
    return;
  }
  if (data.kind === 'password_reset') {
    await sendPasswordReset(data.email, (message) => getMailer().send(message));
    return;
  }
  if (!(await shouldDeliverInvitation(data.invitationId, data.tokenHash))) return;
  await getMailer().send(data.message);
}

const isLastAttempt = (job: Job<MailJobData> | undefined): boolean => job !== undefined && job.attemptsMade >= (job.opts.attempts ?? 1);

export function startMailWorker(): Worker<MailJobData> {
  const worker = new Worker<MailJobData>(QUEUE_NAMES.mail, processMailJob, { connection: redisConnection });
  worker.on('failed', (job, err) => {
    console.error(`mail job ${job?.id ?? '?'} failed: ${err.name}`);
    if (job?.data.kind === 'notification' && isLastAttempt(job)) {
      markEmailFailed(pool, job.data.notificationIds).catch((e: unknown) =>
        console.error(`mail job ${job.id ?? '?'}: could not mark the alerts failed: ${e instanceof Error ? e.name : 'error'}`),
      );
    }
    // T-1712 D6: after the final attempt a reminder is marked `failed` with the error name only.
    if (job?.data.kind === 'payment_reminder' && isLastAttempt(job)) {
      markReminderFailed(job.data.companyId, job.data.reminderId, err.name).catch((e: unknown) =>
        console.error(`mail job ${job.id ?? '?'}: could not mark the reminder failed: ${e instanceof Error ? e.name : 'error'}`),
      );
    }
  });
  return worker;
}
