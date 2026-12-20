import type { PoolClient } from 'pg';

import * as repo from './settings.repository.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * Called by `tenancy.insertCompanyWithDefaults` right after Masters and
 * accounting provisioning, in the same widened session (T-0901 D13).
 * Idempotent. Imports only its own repository and the Masters public service,
 * never `settings.service`, so `tenancy` can call it without an import cycle.
 *
 * Rounding is provisioned ON with the seeded *Round Off* ledger (found by name
 * under *Indirect Expenses*); if the company has none, rounding is provisioned
 * OFF with no ledger. Never an error at company creation.
 */
export async function provisionCompanyDefaults(client: PoolClient, companyId: string): Promise<void> {
  const groups = await mastersService.listSystemGroupIds(client, companyId);
  const indirectExpenses = groups['indirect_expenses'];
  let roundOffLedgerId: string | null = null;
  if (indirectExpenses) {
    const ledgers = await mastersService.listReportLedgers(client, companyId);
    roundOffLedgerId = ledgers.find((l) => l.groupId === indirectExpenses && l.name.trim().toLowerCase() === 'round off')?.id ?? null;
  }
  await repo.insertSettingsIfAbsent(client, companyId, roundOffLedgerId);
}
