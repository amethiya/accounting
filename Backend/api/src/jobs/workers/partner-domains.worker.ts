import { Worker } from 'bullmq';

import { pool } from '../../db/client.js';
import { recheckAll } from '../../modules/branding/branding.domains.service.js';
import { QUEUE_NAMES, partnerDomainsQueue, redisConnection } from '../queues.js';

/**
 * T-5601: looks up the DNS records of partners' own web addresses. New ones connect by themselves within the hour; a
 * working one is looked at once a day. Which ones are due is decided in the service, so extra runs are harmless.
 */
export function startPartnerDomainsWorker(): Worker {
  const worker = new Worker(
    QUEUE_NAMES.partnerDomains,
    async () => {
      const counts = await recheckAll(pool);
      if (counts.checked + counts.failed > 0) console.warn(`partner-domains check: ${JSON.stringify(counts)}`);
    },
    { connection: redisConnection },
  );
  worker.on('failed', (_job, err) => {
    console.error(`partner-domains job failed: ${err.name}`);
  });
  void partnerDomainsQueue.upsertJobScheduler('partner-domains-hourly', { pattern: '0 20 * * * *' }, { name: 'check', data: {} }).catch((err: unknown) => {
    console.error(`partner-domains: could not register the schedule: ${err instanceof Error ? err.name : 'error'}`);
  });
  return worker;
}
