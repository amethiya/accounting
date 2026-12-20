import { Worker } from 'bullmq';
import { type Gst2bImportJobData } from '../queues.js';
/**
 * GSTR-2B import worker (T-1905 D2). All the work lives in `gst.gstr2b.import.ts`; this file only wires the queue to
 * it and runs the start-up sweep. This is the ONLY caller of the parser client's `extractGstr2b` (HANDOFF 9.15). The
 * job payload is `{ companyId, uploadId }`: nothing else about the company or the file travels through Redis.
 */
export declare function startGst2bImportWorker(): Worker<Gst2bImportJobData>;
