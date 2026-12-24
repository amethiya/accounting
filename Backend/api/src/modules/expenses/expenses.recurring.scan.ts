import { EXPENSE_RECURRING_FEATURE } from '@books/shared';
import type { Pool, PoolClient } from 'pg';

import * as documentsRepo from './expenses.documents.repository.js';
import * as repo from './expenses.recurring.repository.js';
import * as service from './expenses.recurring.service.js';
import { AppError } from '../../common/errors.js';
import * as reviewService from '../review/review.service.js';
import * as settingsService from '../settings/settings.service.js';
import { assertDocumentChangeAllowed } from '../subscriptions/subscriptions.entitlements.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-1506 D4/D5: the scan the daily job runs. It opens a platform-scope session only to READ which
 * profiles are due (ids), then processes each profile in its own COMPANY-scoped transaction as the
 * profile's owner, so every write is under that company's row-level security. One profile failing
 * never stops the others. Nothing but ids and error codes is logged.
 */
export interface DueRef {
  id: string;
  companyId: string;
  ownerUserId: string;
}

export type ProfileOutcome = 'generated' | 'nothing_due' | 'skipped_feature_off' | 'skipped_plan' | 'paused_owner_no_access' | 'paused_generation_failed';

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

/** The profiles due today (Asia/Kolkata) across every company: ids only. */
export async function listDue(pool: Pool): Promise<DueRef[]> {
  return inTransaction(pool, async (client) => {
    await tenancyService.openJobPlatformSession(client);
    return repo.listDue(client, await documentsRepo.today(client));
  });
}

/** D3/D4 for one profile, in one company-scoped transaction. Nothing is half-generated. */
export async function processProfile(pool: Pool, ref: DueRef): Promise<ProfileOutcome> {
  return inTransaction(pool, async (client) => {
    const tenancy = await tenancyService.openJobCompanySession(client, ref.ownerUserId, ref.companyId);
    // The feature is checked per company: off means skipped, not paused.
    if (!(await settingsService.isFeatureEnabled(client, ref.companyId, EXPENSE_RECURRING_FEATURE))) return 'skipped_feature_off';

    const today = await documentsRepo.today(client);
    const row = await repo.findProfile(client, ref.companyId, ref.id, true);
    if (!row || row.status !== 'active' || row.nextRunDate === null || row.nextRunDate > today) return 'nothing_due';
    // The owner may have changed since the scan read it; the lock makes this the current owner.
    if (row.ownerUserId !== ref.ownerUserId) return 'nothing_due';

    const system = { client, companyId: ref.companyId, actor: { userId: row.ownerUserId } };
    if (!tenancy.via) {
      await service.pauseForSystem(system, row, 'owner_no_access', 'EXPENSE_RECURRING_OWNER_NO_ACCESS');
      return 'paused_owner_no_access';
    }
    const ctx = await reviewService.buildReviewCtx({ client, companyId: ref.companyId, userId: row.ownerUserId, tenancy });
    if (!ctx.permissions.has('expenses.create')) {
      await service.pauseForSystem(system, row, 'owner_no_access', 'EXPENSE_RECURRING_OWNER_NO_ACCESS');
      return 'paused_owner_no_access';
    }

    // A stopped plan, or one without this feature, skips the profile without pausing it: paying is enough to carry on.
    try {
      await assertDocumentChangeAllowed(client, ref.companyId, ctx.via, 'expenses');
    } catch (err) {
      if (err instanceof AppError) return 'skipped_plan';
      throw err;
    }

    try {
      const { generated } = await service.attempt(client, () => service.generateDue(ctx, row.id, { upTo: today }));
      return generated.length > 0 ? 'generated' : 'nothing_due';
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      await service.pauseForSystem(system, row, 'generation_failed', err.reason);
      return 'paused_generation_failed';
    }
  });
}

/** The whole scan. Returns counts per outcome; a profile that fails unexpectedly is counted and logged by id. */
export async function runScan(pool: Pool): Promise<Record<ProfileOutcome | 'errored', number>> {
  const counts: Record<ProfileOutcome | 'errored', number> = {
    generated: 0,
    nothing_due: 0,
    skipped_feature_off: 0,
    skipped_plan: 0,
    paused_owner_no_access: 0,
    paused_generation_failed: 0,
    errored: 0,
  };
  for (const ref of await listDue(pool)) {
    try {
      counts[await processProfile(pool, ref)] += 1;
    } catch (err) {
      counts.errored += 1;
      console.error(`expenses-recurring: profile ${ref.id} failed: ${err instanceof Error ? err.name : 'error'}`);
    }
  }
  return counts;
}
