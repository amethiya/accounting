import { type ExpenseRecurringBody, type ExpenseRecurringDetail, type ExpenseRecurringListQuery, type ExpenseRecurringView, type Paginated, type RecurringPauseReason } from '@books/shared';
import type { PoolClient } from 'pg';
import * as repo from './expenses.recurring.repository.js';
import type { ExpensesCtx } from './expenses.types.js';
import { AppError } from '../../common/errors.js';
/**
 * T-1506: recurring expense profiles. A profile is an expense template plus a schedule; a run saves a
 * DRAFT expense dated its scheduled day and nothing else. This module never numbers, submits, posts or
 * attaches a receipt (HANDOFF section 9.4, plan section 4.3): the drafts go through `core.createDraft`,
 * the same save a user's own draft takes, so nothing here writes a voucher.
 *
 * Every function runs in the CALLER's transaction through `ctx.client`; none begins or commits. The
 * scan (`expenses.recurring.scan.ts`) opens one transaction per profile. The service takes no permission
 * decisions: the controller does (the scan resolves the owner's permissions itself, D4).
 */
export declare const MAX_PER_RUN = 24;
type Row = repo.ProfileRow;
type AuditCtx = Pick<ExpensesCtx, 'client' | 'companyId' | 'actor'>;
/** Runs `fn` inside a savepoint: a failure undoes only what `fn` wrote, and the transaction stays usable. */
export declare function attempt<T>(client: PoolClient, fn: () => Promise<T>): Promise<T>;
export declare function list(ctx: ExpensesCtx, query: ExpenseRecurringListQuery): Promise<Paginated<ExpenseRecurringView>>;
export declare function get(ctx: ExpensesCtx, id: string): Promise<ExpenseRecurringDetail>;
/** D1, D2, D8: validates the template and schedule, then saves an active profile. The first run is the first date on or after the start. */
export declare function create(ctx: ExpensesCtx, body: ExpenseRecurringBody): Promise<ExpenseRecurringView>;
/**
 * D7: edit while not ended, at the version the caller saw. A schedule change recomputes the next run
 * from today; drafts already generated are untouched. The editor becomes the owner (D4).
 */
export declare function update(ctx: ExpensesCtx, id: string, body: ExpenseRecurringBody, expectedVersion: number): Promise<ExpenseRecurringView>;
/** `active -> paused` with reason `manual`. */
export declare function pause(ctx: ExpensesCtx, id: string, expectedVersion: number): Promise<ExpenseRecurringView>;
/**
 * `paused -> active`. The next run is the next occurrence on or after today (the missed dates are
 * skipped) unless `catchUp` keeps them. A schedule that has since finished ends the profile.
 */
export declare function resume(ctx: ExpensesCtx, id: string, body: {
    expectedVersion: number;
    catchUp?: boolean | undefined;
}): Promise<ExpenseRecurringView>;
/** `active|paused -> ended`, final: no next run. */
export declare function end(ctx: ExpensesCtx, id: string, expectedVersion: number): Promise<ExpenseRecurringView>;
export interface Generated {
    id: string;
    date: string;
}
/**
 * D3: generate every occurrence due on or before `upTo` (at most 24 per run, Q-SAL-16 A: each missed
 * one is created, dated its scheduled day) as unnumbered DRAFT expenses, as `ctx.actor`. The profile
 * row is locked; an occurrence that already has its draft is skipped, so a rerun is a no-op. Throws the
 * save's own error when a draft cannot be saved: the caller decides whether that pauses the profile.
 * Not wrapped in a savepoint here, so the caller can undo the whole run (use `attempt`).
 */
export declare function generateDue(ctx: ExpensesCtx, profileId: string, opts: {
    upTo: string;
}): Promise<{
    generated: Generated[];
    profile: Row;
}>;
/** D4: pauses an active profile for a system reason (`owner_no_access`, `generation_failed`) and records the error code. */
export declare function pauseForSystem(ctx: AuditCtx, row: Pick<Row, 'id' | 'name' | 'partyId' | 'nextRunDate'>, reason: Extract<RecurringPauseReason, 'owner_no_access' | 'generation_failed'>, errorCode: string | null): Promise<void>;
export type RunNowResult = {
    ok: true;
    profile: ExpenseRecurringView;
    generated: Generated[];
} | {
    ok: false;
    error: AppError;
};
/**
 * D6: `run-now` as the caller. A save failure undoes the run, pauses the profile (`generation_failed`)
 * and comes back as `{ ok: false, error }` so the controller can answer 422 without rolling the pause back.
 */
export declare function runNow(ctx: ExpensesCtx, id: string): Promise<RunNowResult>;
export {};
