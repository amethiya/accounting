import { Worker } from 'bullmq';
import type { ParseStatementJobData } from '../../modules/statement/statement.types.js';
export declare function startParseStatementWorker(): Worker<ParseStatementJobData>;
