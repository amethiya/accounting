import { Worker } from 'bullmq';
import { pool } from '../../db/client.js';
import { runScan } from '../../modules/sales/sales.recurring.scan.js';
import { QUEUE_NAMES, redisConnection, salesRecurringQueue } from '../queues.js';
/**
 * Recurring-invoice worker (T-1306 D5). All the work is in `sales.recurring.scan.ts`; this wires the
 * queue to it. At start-up it registers the daily job scheduler (06:00 Asia/Kolkata, upserted so a
 * restart never duplicates it) and queues one immediate `scan` for catch-up after the process was off.
 * The scan is idempotent (one draft per profile and occurrence), so repeats are harmless. It creates
 * drafts only: nothing is numbered, submitted, posted or sent (HANDOFF section 9.4).
 */
const SCHEDULER_ID = 'sales-recurring-daily';
async function registerSchedule() {
    await salesRecurringQueue.upsertJobScheduler(SCHEDULER_ID, { pattern: '0 0 6 * * *', tz: 'Asia/Kolkata' }, { name: 'scan', data: {} });
    await salesRecurringQueue.add('scan', {});
}
export function startSalesRecurringWorker() {
    const worker = new Worker(QUEUE_NAMES.salesRecurring, async () => {
        const counts = await runScan(pool);
        console.warn(`sales-recurring scan: ${JSON.stringify(counts)}`);
    }, { connection: redisConnection });
    worker.on('failed', (job, err) => {
        console.error(`sales-recurring job ${job?.id ?? '?'} failed: ${err.name}`);
    });
    void registerSchedule().catch((err) => {
        console.error(`sales-recurring: could not register the schedule: ${err instanceof Error ? err.name : 'error'}`);
    });
    return worker;
}
//# sourceMappingURL=sales-recurring.worker.js.map