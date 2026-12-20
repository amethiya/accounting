import { Worker } from 'bullmq';
import { type MailJobData } from '../queues.js';
export declare function startMailWorker(): Worker<MailJobData>;
