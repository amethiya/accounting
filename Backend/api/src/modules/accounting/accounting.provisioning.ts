import type { PoolClient } from 'pg';

import { provisionLedgerDefaults } from './accounting.ledger-defaults.js';
import * as repo from './accounting.repository.js';
import { financialYearOf } from './accounting.rules.js';
import type { AccountingActor } from './accounting.types.js';

/**
 * Called by `tenancy.insertCompanyWithDefaults` right after Masters
 * provisioning, in the same widened session (T-0801 WP-C). Idempotent.
 *
 * Writes the settings row: books start = the start of the financial year
 * containing today. A financial-year row is NOT created here, because the first
 * one freezes the company's FY start month (BKA06) and the profile (T-0704)
 * may still be completing.
 *
 * T-1301 D7: also provisions every ledger default in the registry (sales, the output-tax
 * ledgers and, from T-1401, purchase, input-tax and RCM payable). Masters must have provisioned the groups first (tenancy and the
 * demo seed both call it before this). `actor` is the signing-up user, or null
 * for system provisioning.
 */
export async function provisionCompanyDefaults(client: PoolClient, companyId: string, actor: AccountingActor | null = null): Promise<void> {
  const startMonth = await repo.getFyStartMonth(client, companyId);
  const today = await repo.today(client);
  await repo.insertSettingsIfAbsent(client, companyId, financialYearOf(today, startMonth).startDate);
  await provisionLedgerDefaults(client, companyId, actor);
}
