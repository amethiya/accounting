const lists = new WeakMap();
/** Called once per request client by the tenancy plugin. */
export function trackRequestClient(client) {
    const list = [];
    lists.set(client, list);
    return list;
}
/**
 * Registers `action` to run after COMMIT. A client the tenancy plugin did not
 * check out has no commit hook, so running later is impossible and running now
 * would be the bug this exists to prevent: it throws instead (fail closed).
 */
export function afterCommit(client, action) {
    const list = lists.get(client);
    if (!list) {
        throw new Error('afterCommit: this client is not a tracked request client; the action would never run after COMMIT.');
    }
    list.push(action);
}
/** Removes and returns the pending actions (empty for an untracked client). */
export function takeAfterCommit(client) {
    const list = lists.get(client) ?? [];
    lists.delete(client);
    return list;
}
/** The number of actions queued so far; pair with `afterCommitRollbackTo` around a SAVEPOINT. */
export function afterCommitMark(client) {
    return lists.get(client)?.length ?? 0;
}
/**
 * Drops the actions queued since `mark`. Call it after `ROLLBACK TO SAVEPOINT`:
 * the work they announce was undone, so they must not run after COMMIT.
 */
export function afterCommitRollbackTo(client, mark) {
    const list = lists.get(client);
    if (list && list.length > mark)
        list.length = mark;
}
//# sourceMappingURL=after-commit.js.map