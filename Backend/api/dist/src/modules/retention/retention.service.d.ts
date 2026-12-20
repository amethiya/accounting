import type { RetentionOverview } from '@books/shared';
import type { Pool, PoolClient } from 'pg';
import * as repo from './retention.repository.js';
/** Returns null when another run holds the lock. */
export declare function runPurge(pool: Pool, trigger: 'schedule' | 'startup'): Promise<repo.RunTotals | null>;
/** The next 03:30 Asia/Kolkata (= 22:00 UTC, India has no daylight saving). */
export declare function nextScheduledRun(now: Date): Date;
/** Read-only overview for the platform team. The caller's request client is already platform-scoped. */
export declare function getOverview(client: PoolClient): Promise<RetentionOverview>;
