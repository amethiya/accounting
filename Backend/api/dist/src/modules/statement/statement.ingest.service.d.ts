import { type Job } from 'bullmq';
import { type ParseStatementJobData } from './statement.types.js';
export declare function processUpload(job: Job<ParseStatementJobData>): Promise<void>;
/** M2-D10b — includes the running balance, so it exists only when the balance is present. */
export declare function computeFingerprint(input: {
    bankAccountId: string;
    txnDate: string;
    debit: string | null;
    credit: string | null;
    runningBalance: string | null;
    narration: string;
    reference: string | null;
}): string | null;
