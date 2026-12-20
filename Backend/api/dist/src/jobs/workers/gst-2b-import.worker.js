import { Worker } from 'bullmq';
import { processUpload, sweepPending } from '../../modules/gst/gst.gstr2b.import.js';
import { QUEUE_NAMES, redisConnection } from '../queues.js';
/**
 * GSTR-2B import worker (T-1905 D2). All the work lives in `gst.gstr2b.import.ts`; this file only wires the queue to
 * it and runs the start-up sweep. This is the ONLY caller of the parser client's `extractGstr2b` (HANDOFF 9.15). The
 * job payload is `{ companyId, uploadId }`: nothing else about the company or the file travels through Redis.
 */
export function startGst2bImportWorker() {
    const worker = new Worker(QUEUE_NAMES.gst2bImport, (job) => processUpload(job), {
        connection: redisConnection,
    });
    worker.on('failed', (job, err) => {
        console.error(`gst-2b-import job ${job?.id ?? '?'} failed: ${err.name}`);
    });
    void sweepPending()
        .then((n) => console.warn(`gst-2b-import sweep: ${n} pending upload(s) queued.`))
        .catch((err) => console.error(`gst-2b-import: start-up sweep failed: ${err instanceof Error ? err.name : 'error'}`));
    return worker;
}
//# sourceMappingURL=gst-2b-import.worker.js.map