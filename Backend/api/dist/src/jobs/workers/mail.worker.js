import { Worker } from 'bullmq';
import { getMailer } from '../../lib/mailer.js';
import { markReminderFailed, markReminderSent, shouldDeliverReminder } from '../../modules/reports/reports.reminders.public.js';
import { shouldDeliverInvitation } from '../../modules/users/users.invitations.public.js';
import { QUEUE_NAMES, redisConnection } from '../queues.js';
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
async function processMailJob(job) {
    const data = job.data;
    if (data.kind === 'payment_reminder') {
        // T-1712 D6: only a still-`queued` row is sent; then it is marked `sent` (and audited as its creator).
        if (!(await shouldDeliverReminder(data.companyId, data.reminderId)))
            return;
        await getMailer().send(data.message);
        await markReminderSent(data.companyId, data.reminderId);
        return;
    }
    if (!(await shouldDeliverInvitation(data.invitationId, data.tokenHash)))
        return;
    await getMailer().send(data.message);
}
const isLastAttempt = (job) => job !== undefined && job.attemptsMade >= (job.opts.attempts ?? 1);
export function startMailWorker() {
    const worker = new Worker(QUEUE_NAMES.mail, processMailJob, { connection: redisConnection });
    worker.on('failed', (job, err) => {
        console.error(`mail job ${job?.id ?? '?'} failed: ${err.name}`);
        // T-1712 D6: after the final attempt a reminder is marked `failed` with the error name only.
        if (job?.data.kind === 'payment_reminder' && isLastAttempt(job)) {
            markReminderFailed(job.data.companyId, job.data.reminderId, err.name).catch((e) => console.error(`mail job ${job.id ?? '?'}: could not mark the reminder failed: ${e instanceof Error ? e.name : 'error'}`));
        }
    });
    return worker;
}
//# sourceMappingURL=mail.worker.js.map