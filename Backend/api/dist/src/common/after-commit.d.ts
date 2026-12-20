import type { PoolClient } from 'pg';
/**
 * Work that must run only AFTER the request transaction has committed
 * (T-0708): a cache invalidation, for example. Doing it earlier opens a gap
 * in which a concurrent request re-reads the still-committed OLD state and
 * re-caches it for the full TTL.
 *
 * One list per request. `tenancy.plugin.ts` creates it when it checks out the
 * request's client (and exposes the same array as `request.afterCommit`);
 * services only hold the client, so they register through `afterCommit(client, fn)`.
 * `finalizeRequestTransaction` runs the list after a successful COMMIT and
 * drops it on ROLLBACK. Actions are best-effort and never fail the response:
 * they run after the data is durable, so each must tolerate its own failure
 * (the permission cache has a TTL backstop).
 */
export type AfterCommitAction = () => Promise<void>;
/** Called once per request client by the tenancy plugin. */
export declare function trackRequestClient(client: PoolClient): AfterCommitAction[];
/**
 * Registers `action` to run after COMMIT. A client the tenancy plugin did not
 * check out has no commit hook, so running later is impossible and running now
 * would be the bug this exists to prevent: it throws instead (fail closed).
 */
export declare function afterCommit(client: PoolClient, action: AfterCommitAction): void;
/** Removes and returns the pending actions (empty for an untracked client). */
export declare function takeAfterCommit(client: PoolClient): AfterCommitAction[];
/** The number of actions queued so far; pair with `afterCommitRollbackTo` around a SAVEPOINT. */
export declare function afterCommitMark(client: PoolClient): number;
/**
 * Drops the actions queued since `mark`. Call it after `ROLLBACK TO SAVEPOINT`:
 * the work they announce was undone, so they must not run after COMMIT.
 */
export declare function afterCommitRollbackTo(client: PoolClient, mark: number): void;
