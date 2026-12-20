import type { PoolClient } from 'pg';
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
export declare function provisionCompanyDefaults(client: PoolClient, companyId: string): Promise<void>;
