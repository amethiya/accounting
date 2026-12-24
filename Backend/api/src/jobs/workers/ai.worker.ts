import { Worker } from 'bullmq';

import { pool } from '../../db/client.js';
import * as ai from '../../modules/ai/ai.runs.service.js';
import { enqueueAi, QUEUE_NAMES, redisConnection, type AiJobData } from '../queues.js';

/** M57: asks the AI company and stores what came back. */
const AT_ONCE = 4;

export function startAiWorker(): Worker<AiJobData> {
  const worker = new Worker<AiJobData>(QUEUE_NAMES.ai, (job) => ai.answer(pool, job.data.runId, job.attemptsMade + 1 >= (job.opts.attempts ?? 1)), { connection: redisConnection, concurrency: AT_ONCE });
  worker.on('failed', (job, err) => {
    console.error(`ai job ${job?.id ?? '?'} failed: ${err.message}`);
    if (!job || job.attemptsMade < (job.opts.attempts ?? 1)) return;
    ai.giveUp(pool, job.data.runId).catch((e: unknown) => console.error('ai: could not close a failed question:', e instanceof Error ? e.message : 'error'));
  });
  void ai
    .pickUp(pool)
    .then((ids) => Promise.all(ids.map(enqueueAi)))
    .catch((err: unknown) => console.error('ai: could not pick up waiting questions:', err instanceof Error ? err.message : 'error'));
  return worker;
}
