import type { PoolClient } from 'pg';

import { afterCommit } from './after-commit.js';

/** Announces something that happened, after COMMIT, to whoever listens. A listener that fails never fails the request. */
export function eventChannel<E extends { kind: string }>(name: string): { on: (handler: (event: E) => void | Promise<void>) => void; emit: (client: PoolClient, event: E) => void } {
  const handlers: ((event: E) => void | Promise<void>)[] = [];
  return {
    on: (handler) => void handlers.push(handler),
    emit: (client, event) =>
      afterCommit(client, async () => {
        for (const handler of handlers) {
          try {
            await handler(event);
          } catch (err) {
            console.error(`${name}: a listener for ${event.kind} failed:`, err instanceof Error ? err.message : 'unknown error');
          }
        }
      }),
  };
}
