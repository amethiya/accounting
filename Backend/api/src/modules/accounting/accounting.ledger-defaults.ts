import { findLedgerDefault, LEDGER_DEFAULT_KEYS, type LedgerDefaultDef, type LedgerDefaultKey } from '@books/shared';
import type { PoolClient } from 'pg';

import * as repo from './accounting.repository.js';
import type { AccountingActor, AccountingCtx } from './accounting.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';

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

export async function resolveLedgerDefaults<K extends LedgerDefaultKey>(ctx: AccountingCtx, keys: readonly K[]): Promise<Record<K, LedgerDefaultRef>> {
  return resolveWith(ctx.client, ctx.companyId, keys, ctx.actor);
}

/**
 * T-1907 D6: the read-only twin of `resolveLedgerDefaults`. It reads the existing mapping and never provisions, adopts or
 * audits; a key with no ledger yet is `null` (a report treats that as zero movement).
 */
export async function peekLedgerDefaults<K extends LedgerDefaultKey>(ctx: Pick<AccountingCtx, 'client' | 'companyId'>, keys: readonly K[]): Promise<Record<K, LedgerDefaultRef | null>> {
  const unique = [...new Set(keys)];
  const mapped = await repo.getLedgerDefaults(ctx.client, ctx.companyId, unique);
  const ids = [...new Set(mapped.values())];
  const ledgers = ids.length > 0 ? await mastersService.getPostingLedgers(ctx.client, ctx.companyId, ids) : [];
  const nameById = new Map(ledgers.map((l) => [l.id, l.name]));
  const out = {} as Record<K, LedgerDefaultRef | null>;
  for (const key of keys) {
    const id = mapped.get(key);
    const name = id ? nameById.get(id) : undefined;
    out[key] = id && name !== undefined ? { id, name } : null;
  }
  return out;
}

/** Provisions every default for a company (new company signup, demo seed). Idempotent. */
export async function provisionLedgerDefaults(client: PoolClient, companyId: string, actor: AccountingActor | null): Promise<void> {
  // Iterates the registry so a module adding a key (T-1401: purchase and input tax) never edits this function.
  const keys: readonly LedgerDefaultKey[] = LEDGER_DEFAULT_KEYS.filter((d: LedgerDefaultDef) => !d.onDemand).map((d) => d.key);
  await resolveWith(client, companyId, keys, actor);
}

async function resolveWith<K extends LedgerDefaultKey>(
  client: PoolClient,
  companyId: string,
  keys: readonly K[],
  actor: AccountingActor | null,
): Promise<Record<K, LedgerDefaultRef>> {
  const unique = [...new Set(keys)];
  let mapped = await repo.getLedgerDefaults(client, companyId, unique);
  if (unique.some((k) => !mapped.has(k))) {
    await repo.lockLedgerDefaults(client, companyId);
    mapped = await repo.getLedgerDefaults(client, companyId, unique);
    for (const key of unique) {
      if (mapped.has(key)) continue;
      const def = findLedgerDefault(key);
      if (!def) throw new Error(`resolveLedgerDefaults: unknown ledger default key "${key}".`);
      mapped.set(key, await provisionOne(client, companyId, def, actor));
    }
  }

  const ids = [...new Set(mapped.values())];
  const ledgers = await mastersService.getPostingLedgers(client, companyId, ids);
  const nameById = new Map(ledgers.map((l) => [l.id, l.name]));
  const out = {} as Record<K, LedgerDefaultRef>;
  for (const key of keys) {
    const id = mapped.get(key);
    if (!id) throw new Error(`resolveLedgerDefaults: no ledger for key "${key}".`);
    const name = nameById.get(id);
    if (name === undefined) throw new Error(`resolveLedgerDefaults: ledger ${id} for key "${key}" no longer exists.`);
    out[key] = { id, name };
  }
  return out;
}

/** Returns the ledger id the key now points at. */
async function provisionOne(client: PoolClient, companyId: string, def: LedgerDefaultDef, actor: AccountingActor | null): Promise<string> {
  const groups = await mastersService.listSystemGroupIds(client, companyId);
  const groupId = groups[def.groupKey];
  if (!groupId) throw new AppError('MASTERS_SYSTEM_GROUP_MISSING', { name: def.groupKey });

  const masterActor = actor ? { userId: actor.userId, ...(actor.ip ? { ip: actor.ip } : {}), ...(actor.requestId ? { requestId: actor.requestId } : {}) } : {};
  let ledgerId: string;
  let how: 'adopted' | 'created';
  const existing = await mastersService.findLedgerByName(client, companyId, def.name);
  if (existing) {
    if (existing.groupId !== groupId || existing.status !== 'active') {
      throw new AppError('ACCOUNTING_LEDGER_DEFAULT_CONFLICT', { key: def.key, name: def.name });
    }
    ledgerId = existing.id;
    how = 'adopted';
  } else {
    const created = await mastersService.createLedger(client, companyId, { name: def.name, groupId, ...(def.isNonCashExpense ? { isNonCashExpense: true } : {}) }, masterActor, { isSystem: true });
    ledgerId = created.id;
    how = 'created';
  }

  await repo.insertLedgerDefault(client, companyId, def.key, ledgerId, actor?.userId ?? null);
  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.ACCOUNTING_LEDGER_DEFAULT_PROVISIONED,
      scopeType: 'company',
      scopeId: companyId,
      companyId,
      entityType: 'accounting_ledger_default',
      entityId: ledgerId,
      summary: { key: def.key, name: def.name, how },
    },
    masterActor,
  );
  return ledgerId;
}
