import { type LedgerDefaultKey } from '@books/shared';
import type { PoolClient } from 'pg';
import type { AccountingActor, AccountingCtx } from './accounting.types.js';
/**
 * T-1301 D7: ledger defaults. `resolveLedgerDefaults` maps logical keys (sales,
 * output_cgst, ...) to the company's ledgers and provisions a missing key
 * lazily, in the caller's transaction:
 *   (a) adopt an existing active ledger with exactly that name in the expected group;
 *   (b) otherwise create it through `mastersService.createLedger` as a system ledger;
 *   (c) if that name is taken by a ledger in another group (or an inactive one),
 *       refuse with 409 `ACCOUNTING_LEDGER_DEFAULT_CONFLICT { key, name }`.
 * A transaction-scoped advisory lock serialises concurrent first use per company.
 */
export interface LedgerDefaultRef {
    id: string;
    name: string;
}
export declare function resolveLedgerDefaults<K extends LedgerDefaultKey>(ctx: AccountingCtx, keys: readonly K[]): Promise<Record<K, LedgerDefaultRef>>;
/**
 * T-1907 D6: the read-only twin of `resolveLedgerDefaults`. It reads the existing mapping and never provisions, adopts or
 * audits; a key with no ledger yet is `null` (a report treats that as zero movement).
 */
export declare function peekLedgerDefaults<K extends LedgerDefaultKey>(ctx: Pick<AccountingCtx, 'client' | 'companyId'>, keys: readonly K[]): Promise<Record<K, LedgerDefaultRef | null>>;
/** Provisions every default for a company (new company signup, demo seed). Idempotent. */
export declare function provisionLedgerDefaults(client: PoolClient, companyId: string, actor: AccountingActor | null): Promise<void>;
