import { afterCommit } from '../../common/after-commit.js';
/**
 * T-1801 D13 - notification hooks, not a feature. A handler is registered in-process; each event is queued with
 * `afterCommit`, so a handler runs only after COMMIT and never on rollback. A handler error is logged (never the
 * payload) and never fails the request. v1 registers none; M16 adds in-app and email delivery.
 */
const handlers = [];
export function onClientRequestEvent(handler) {
    handlers.push(handler);
    return () => {
        const i = handlers.indexOf(handler);
        if (i >= 0)
            handlers.splice(i, 1);
    };
}
export function emitClientRequestEvent(client, event) {
    afterCommit(client, async () => {
        for (const handler of [...handlers]) {
            try {
                await handler(event);
            }
            catch (err) {
                console.error(`client-requests: a ${event.kind} notification handler failed (request ${event.requestId}):`, err instanceof Error ? err.message : 'unknown error');
            }
        }
    });
}
//# sourceMappingURL=client-requests.events.js.map