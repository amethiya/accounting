import type { PoolClient } from 'pg';

import type { ReviewDomainEvent, ReviewEventHandler } from './review.types.js';
import { afterCommit } from '../../common/after-commit.js';

/**
 * T-1001 D14 — notification hooks, not a feature. A handler is registered
 * in-process; the engine queues each event with `afterCommit` (T-0708), so a
 * handler runs only after COMMIT and never on rollback. A handler error is
 * logged (never the payload) and never fails the request. v1 registers none;
 * M16 adds in-app and email delivery.
 */
const handlers: ReviewEventHandler[] = [];

export function onReviewEvent(handler: ReviewEventHandler): () => void {
  handlers.push(handler);
  return () => {
    const i = handlers.indexOf(handler);
    if (i >= 0) handlers.splice(i, 1);
  };
}

export function emitReviewEvent(client: PoolClient, event: ReviewDomainEvent): void {
  afterCommit(client, async () => {
    for (const handler of [...handlers]) {
      try {
        await handler(event);
      } catch (err) {
        console.error(`review: a ${event.kind} notification handler failed (item ${event.itemId}):`, err instanceof Error ? err.message : 'unknown error');
      }
    }
  });
}
