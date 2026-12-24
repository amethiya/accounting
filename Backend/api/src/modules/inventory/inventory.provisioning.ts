import type { PoolClient } from 'pg';

import * as repo from './inventory.repository.js';

export const DEFAULT_GODOWN_NAME = 'Main Godown';

/**
 * T-1201 D3: exactly one default godown per company ("Main Godown"). Called by
 * `tenancy.insertCompanyWithDefaults` right after the accounting provisioning,
 * in the same widened session, and by the demo seed. Idempotent. The migration
 * backfills every company that existed before this ticket.
 *
 * `createdBy` is the signing-up user when there is one; system provisioning
 * (the seed) has none.
 */
export async function provisionCompanyDefaults(client: PoolClient, companyId: string, createdBy: string | null = null): Promise<void> {
  await repo.insertDefaultGodownIfAbsent(client, companyId, DEFAULT_GODOWN_NAME, createdBy);
}
