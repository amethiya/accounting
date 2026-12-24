import type { Pool, PoolClient } from 'pg';

import { today } from './tasks.repository.js';
import * as repo from './tasks.rules.repository.js';
import { generate } from './tasks.rules.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-2602 - the daily scan. A platform session only READS which firms have repeating work (ids); each rule then runs in its own
 * transaction inside that firm's session, under its row-level security. One rule failing never stops the others.
 */
async function inTransaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    try {
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    }
  } finally {
    client.release();
  }
}

export async function runScan(pool: Pool): Promise<{ firms: number; created: number; errored: number }> {
  const firms = await inTransaction(pool, async (client) => {
    await tenancyService.openJobPlatformSession(client);
    return repo.firmsWithActiveRules(client);
  });
  const counts = { firms: firms.length, created: 0, errored: 0 };
  for (const firmId of firms) {
    const ruleIds = await inTransaction(pool, async (client) => {
      await tenancyService.openJobFirmSession(client, firmId);
      return (await repo.listRules(client, firmId)).filter((r) => r.active).map((r) => r.id);
    });
    for (const id of ruleIds) {
      try {
        counts.created += await inTransaction(pool, async (client) => {
          await tenancyService.openJobFirmSession(client, firmId);
          // Locked, then read again: the owner may have changed or deleted the rule since the list was made.
          if ((await repo.lockRule(client, firmId, id)) === null) return 0;
          const [rule] = await repo.listRules(client, firmId, id);
          return rule ? generate(client, firmId, rule, await today(client)) : 0;
        });
      } catch (err) {
        counts.errored += 1;
        console.error(`firm-tasks: rule ${id} failed: ${err instanceof Error ? err.name : 'error'}`);
      }
    }
  }
  return counts;
}
