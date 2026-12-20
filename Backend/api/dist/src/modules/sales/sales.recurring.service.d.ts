import { type Paginated, type RecurringListQuery, type RecurringPauseReason, type RecurringProfileBody, type RecurringProfileDetail, type RecurringProfileView, type RecurringResumeBody } from '@books/shared';
import type { PoolClient } from 'pg';
import * as repo from './sales.recurring.repository.js';
import type { SalesCtx } from './sales.types.js';
import { AppError } from '../../common/errors.js';
/**
 * T-1306: recurring invoice profiles. A profile is an invoice template plus a schedule; a run saves a
 * DRAFT invoice dated its scheduled day and nothing else. This module never numbers, submits, posts or
 * mails anything (HANDOFF section 9.4, plan section 4.3): the drafts go through `core.createDraft`, the
 * same save a user's own draft takes, so nothing here writes a voucher.
 *
 * Every function runs in the CALLER's transaction through `ctx.client`; none begins or commits. The
 * scan (`sales.recurring.scan.ts`) opens one transaction per profile. The service takes no permission
 * decisions: the controller does (the scan resolves the owner's permissions itself, D4).
 */
export declare const MAX_PER_RUN = 24;
type Row = repo.ProfileRow;
/** Runs `fn` inside a savepoint: a failure undoes only what `fn` wrote, and the transaction stays usable. */
export declare function attempt<T>(client: PoolClient, fn: () => Promise<T>): Promise<T>;
export declare function list(ctx: SalesCtx, query: RecurringListQuery): Promise<Paginated<RecurringProfileView>>;
export declare function get(ctx: SalesCtx, id: string): Promise<RecurringProfileDetail>;
/** D1, D2, D8: validates the template and schedule, then saves an active profile. The first run is the first date on or after the start. */
export declare function create(ctx: SalesCtx, body: RecurringProfileBody): Promise<RecurringProfileView>;
/**
 * D7: edit while not ended, at the version the caller saw. A schedule change recomputes the next run
 * from today; drafts already generated are untouched. The editor becomes the owner (D4).
 */
export declare function update(ctx: SalesCtx, id: string, body: RecurringProfileBody, expectedVersion: number): Promise<RecurringProfileView>;
/** `active -> paused` with reason `manual`. */
export declare function pause(ctx: SalesCtx, id: string, expectedVersion: number): Promise<RecurringProfileView>;
/**
 * `paused -> active`. The next run is the next occurrence on or after today (the missed dates are
 * skipped) unless `catchUp` keeps them. A schedule that has since finished ends the profile.
 */
export declare function resume(ctx: SalesCtx, id: string, body: Pick<RecurringResumeBody, 'expectedVersion' | 'catchUp'>): Promise<RecurringProfileView>;
/** `active|paused -> ended`, final: no next run. */
export declare function end(ctx: SalesCtx, id: string, expectedVersion: number): Promise<RecurringProfileView>;
export interface Generated {
    id: string;
    date: string;
}
/**
 * D3: generate every occurrence due on or before `upTo` (at most 24 per run, Q-SAL-16 A: each missed
 * one is created, dated its scheduled day) as unnumbered DRAFT invoices, as `ctx.actor`. The profile
 * row is locked; an occurrence that already has its draft is skipped, so a rerun is a no-op. Throws the
 * save's own error when a draft cannot be saved: the caller decides whether that pauses the profile.
 * Not wrapped in a savepoint here, so the caller can undo the whole run (use `attempt`).
 */
export declare function generateDue(ctx: SalesCtx, profileId: string, opts: {
    upTo: string;
}): Promise<{
    generated: Generated[];
    profile: Row;
}>;
/** D4: pauses an active profile for a system reason (`owner_no_access`, `generation_failed`) and records the error code. */
export declare function pauseForSystem(ctx: Pick<SalesCtx, 'client' | 'companyId' | 'actor'>, row: Pick<Row, 'id' | 'name' | 'customerId' | 'nextRunDate'>, reason: Extract<RecurringPauseReason, 'owner_no_access' | 'generation_failed'>, errorCode: string | null): Promise<void>;
export type RunNowResult = {
    ok: true;
    profile: RecurringProfileView;
    generated: Generated[];
} | {
    ok: false;
    error: AppError;
};
/**
 * D6: `run-now` as the caller. A save failure undoes the run, pauses the profile (`generation_failed`)
 * and comes back as `{ ok: false, error }` so the controller can answer 422 without rolling the pause back.
 */
export declare function runNow(ctx: SalesCtx, id: string): Promise<RunNowResult>;
export {};
