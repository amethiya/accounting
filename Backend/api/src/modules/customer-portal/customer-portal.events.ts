import type { PoolClient } from 'pg';

import { afterCommit } from '../../common/after-commit.js';

/** What the alerts need to know. Ids and counts only; announced after COMMIT, the same way as client requests. */
export interface PortalEvent {
  kind: 'papers_sent' | 'papers_resend';
  companyId: string;
  /** Which side acted, so the other one is told. */
  actorId: string;
  count: number;
  period: string;
}
type Handler = (event: PortalEvent) => void | Promise<void>;
const handlers: Handler[] = [];

export function onPortalEvent(handler: Handler): void {
  handlers.push(handler);
}

export function emitPortalEvent(client: PoolClient, event: PortalEvent): void {
  afterCommit(client, async () => {
    for (const handler of handlers) {
      try {
        await handler(event);
      } catch (err) {
        console.error(`customer-portal: a ${event.kind} alert failed:`, err instanceof Error ? err.message : 'unknown error');
      }
    }
  });
}
