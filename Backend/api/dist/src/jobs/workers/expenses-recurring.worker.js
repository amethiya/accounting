import { Worker } from 'bullmq';
import { pool } from '../../db/client.js';
import { runScan } from '../../modules/expenses/expenses.recurring.scan.js';
import { QUEUE_NAMES, expensesRecurringQueue, redisConnection } from '../queues.js';
/**
 * Recurring-expense worker (T-1506 D5). All the work is in `expenses.recurring.scan.ts`; this wires the
 * queue to it. At start-up it registers the daily job scheduler (06:10 Asia/Kolkata, ten minutes after the sales scan, upserted so a
 * restart never duplicates it) and queues one immediate `scan` for catch-up after the process was off.
 * The scan is idempotent (one draft per profile and occurrence), so repeats are harmless. It creates
 * drafts only: nothing is numbered, submitted, posted or sent (HANDOFF section 9.4).
 */
const SCHEDULER_ID = 'expenses-recurring-daily';
async function registerSchedule() {
    await expensesRecurringQueue.upsertJobScheduler(SCHEDULER_ID, { pattern: '0 10 6 * * *', tz: 'Asia/Kolkata' }, { name: 'scan', data: {} });
    await expensesRecurringQueue.add('scan', {});
}
export function startExpensesRecurringWorker() {
    const worker = new Worker(QUEUE_NAMES.expensesRecurring, async () => {
        const counts = await runScan(pool);
        console.warn(`expenses-recurring scan: ${JSON.stringify(counts)}`);
    }, { connection: redisConnection });
    worker.on('failed', (job, err) => {
        console.error(`expenses-recurring job ${job?.id ?? '?'} failed: ${err.name}`);
    });
    void registerSchedule().catch((err) => {
        console.error(`expenses-recurring: could not register the schedule: ${err instanceof Error ? err.name : 'error'}`);
    });
    return worker;
}
//# sourceMappingURL=expenses-recurring.worker.js.map