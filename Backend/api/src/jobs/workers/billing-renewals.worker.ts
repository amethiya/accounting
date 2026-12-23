import { Worker } from 'bullmq';

import { pool } from '../../db/client.js';
import { runRenewals } from '../../modules/subscriptions/billing.service.js';
import { QUEUE_NAMES, billingRenewalsQueue, redisConnection } from '../queues.js';

/**
 * T-2203: moves subscriptions into their next period and issues the bills, every day at 00:30 Asia/Kolkata and once at
 * start-up for days the service was down. Running it twice is harmless: each subscription is locked and checked again.
 */
const SCHEDULER_ID = 'billing-renewals-daily';

async function registerSchedule(): Promise<void> {
  await billingRenewalsQueue.upsertJobScheduler(SCHEDULER_ID, { pattern: '0 30 0 * * *', tz: 'Asia/Kolkata' }, { name: 'renew', data: { trigger: 'schedule' } });
  await billingRenewalsQueue.add('renew', { trigger: 'startup' });
}

export function startBillingRenewalsWorker(): Worker {
  const worker = new Worker<{ trigger: 'schedule' | 'startup' }>(
    QUEUE_NAMES.billingRenewals,
    async (job) => {
      const totals = await runRenewals(pool);
      if (totals.periods > 0 || totals.failed > 0) console.warn(`billing-renewals ${job.data.trigger}: ${JSON.stringify(totals)}`);
    },
    { connection: redisConnection, concurrency: 1 },
  );
  worker.on('failed', (job, err) => {
    console.error(`billing-renewals job ${job?.id ?? '?'} failed: ${err.name}`);
  });
  void registerSchedule().catch((err: unknown) => {
    console.error(`billing-renewals: could not register the schedule: ${err instanceof Error ? err.name : 'error'}`);
  });
  return worker;
}
