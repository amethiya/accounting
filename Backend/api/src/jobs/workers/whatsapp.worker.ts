import { Worker } from 'bullmq';
import { createHash } from 'node:crypto';

import { pool } from '../../db/client.js';
import { whatsappConfig } from '../../modules/whatsapp/whatsapp.client.js';
import * as whatsapp from '../../modules/whatsapp/whatsapp.service.js';
import { enqueueWhatsApp, QUEUE_NAMES, redisConnection, type WhatsAppJobData } from '../queues.js';

/** Bills by WhatsApp: saves what arrived and answers the sender. Not started while no number is connected. */
const STRANGER_QUIET_SECONDS = 24 * 60 * 60;

/** Someone unknown is told once a day at most. The number itself is not kept. */
async function answerStranger(to: string): Promise<void> {
  const key = `whatsapp:stranger:${createHash('sha256').update(to).digest('hex')}`;
  if ((await redisConnection.set(key, '1', 'EX', STRANGER_QUIET_SECONDS, 'NX')) === 'OK') await whatsapp.reply(to, whatsapp.strangerText());
}

async function run(data: WhatsAppJobData): Promise<void> {
  if (data.kind === 'answer') return whatsapp.answer(pool, data.userId);
  const outcome = await whatsapp.handleMessage(pool, data.messageId);
  if (outcome.then === 'answer') {
    for (const messageId of outcome.again) await enqueueWhatsApp({ kind: 'message', messageId });
    await enqueueWhatsApp({ kind: 'answer', userId: outcome.userId });
  }
  // The message is dealt with by now: a reply that cannot be sent must not run the whole thing again.
  if (outcome.then === 'say') await whatsapp.reply(outcome.to, outcome.text).catch((err: unknown) => console.error('whatsapp: a reply was not sent:', err instanceof Error ? err.message : 'error'));
  if (outcome.then === 'stranger') await answerStranger(outcome.to).catch((err: unknown) => console.error('whatsapp: a reply was not sent:', err instanceof Error ? err.message : 'error'));
}

export function startWhatsAppWorker(): Worker<WhatsAppJobData> | null {
  if (!whatsappConfig()) return null;
  const worker = new Worker<WhatsAppJobData>(QUEUE_NAMES.whatsapp, (job) => run(job.data), { connection: redisConnection, concurrency: 4 });
  // A photo that arrived while an answer was going out asked for an answer that was already running.
  worker.on('completed', (job) => {
    const { data } = job;
    if (data.kind !== 'answer') return;
    whatsapp
      .hasUnanswered(pool, data.userId)
      .then((more) => (more ? enqueueWhatsApp(data) : undefined))
      .catch(() => undefined);
  });
  worker.on('failed', (job, err) => {
    console.error(`whatsapp job ${job?.id ?? '?'} failed: ${err.message}`);
    if (!job || job.data.kind !== 'message' || job.attemptsMade < (job.opts.attempts ?? 1)) return;
    whatsapp
      .giveUp(pool, job.data.messageId)
      .then((userId) => (userId ? enqueueWhatsApp({ kind: 'answer', userId }) : undefined))
      .catch((e: unknown) => console.error('whatsapp: could not close a failed message:', e instanceof Error ? e.message : 'error'));
  });
  void whatsapp
    .pending(pool)
    .then((ids) => Promise.all(ids.map((messageId) => enqueueWhatsApp({ kind: 'message', messageId }))))
    .catch((err: unknown) => console.error('whatsapp: could not pick up waiting messages:', err instanceof Error ? err.message : 'error'));
  return worker;
}
