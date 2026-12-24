import { Worker, type Job } from 'bullmq';

import { processUpload, sweepPending } from '../../modules/gst/gst.gstr2b.import.js';
import { QUEUE_NAMES, redisConnection, type Gst2bImportJobData } from '../queues.js';

/**
 * GSTR-2B import worker (T-1905 D2). All the work lives in `gst.gstr2b.import.ts`; this file only wires the queue to
 * it and runs the start-up sweep. This is the ONLY caller of the parser client's `extractGstr2b` (HANDOFF 9.15). The
 * job payload is `{ companyId, uploadId }`: nothing else about the company or the file travels through Redis.
 */
export function startGst2bImportWorker(): Worker<Gst2bImportJobData> {
  const worker = new Worker<Gst2bImportJobData>(QUEUE_NAMES.gst2bImport, (job: Job<Gst2bImportJobData>) => processUpload(job), {
    connection: redisConnection,
  });
  worker.on('failed', (job, err) => {
    console.error(`gst-2b-import job ${job?.id ?? '?'} failed: ${err.name}`);
  });
  void sweepPending()
    .then((n) => console.warn(`gst-2b-import sweep: ${n} pending upload(s) queued.`))
    .catch((err: unknown) => console.error(`gst-2b-import: start-up sweep failed: ${err instanceof Error ? err.name : 'error'}`));
  return worker;
}
