import type { AccountingCtx } from './accounting.types.js';
import { AppError } from '../../common/errors.js';

/**
 * D13: the voucher-source registry. A voucher whose `source_type` is
 * registered belongs to its owning module and cannot be edited, voided or
 * reversed through the accounting routes. The owner calls `voidVoucher` with
 * `viaSourceModule` itself.
 */
interface VoucherSource {
  ownerModule: string;
}

/** T-2002 D8: the profit-transfer journal of a year-end close. Accounting owns it; only a reopen may void it. */
export const YEAR_END_SOURCE_MODULE = 'accounting';
export const YEAR_END_SOURCE_TYPE = 'year_end_close';

const registry = new Map<string, VoucherSource>([[YEAR_END_SOURCE_TYPE, { ownerModule: YEAR_END_SOURCE_MODULE }]]);

export function registerVoucherSource(sourceType: string, source: VoucherSource): void {
  const existing = registry.get(sourceType);
  if (existing && existing.ownerModule !== source.ownerModule) {
    throw new Error(`Voucher source "${sourceType}" is already owned by "${existing.ownerModule}".`);
  }
  registry.set(sourceType, source);
}

export function getVoucherSource(sourceType: string | null): VoucherSource | undefined {
  return sourceType ? registry.get(sourceType) : undefined;
}

/** Throws unless the caller is the owning module (or the voucher has no registered owner). */
export function assertNotOwnedBySource(sourceType: string | null, viaSourceModule: string | undefined): void {
  const source = getVoucherSource(sourceType);
  if (source && source.ownerModule !== viaSourceModule) {
    if (sourceType === YEAR_END_SOURCE_TYPE) throw new AppError('ACCOUNTING_YEAR_END_VOUCHER_PROTECTED');
    throw new AppError('ACCOUNTING_VOUCHER_OWNED_BY_SOURCE', { module: source.ownerModule });
  }
}

/**
 * T-1601 D9: the void-guard registry. A module that depends on vouchers of another module's source type
 * (banking: a bill-wise allocation against an invoice, bill or expense) registers a guard here; `voidVoucher`
 * runs every guard registered for the voucher's `source_type` right after the ownership check, inside the
 * caller's transaction. A guard refuses by throwing. Accounting imports nothing from the registering module.
 */
export type VoucherVoidGuard = (ctx: AccountingCtx, sourceId: string) => Promise<void>;

const voidGuards = new Map<string, VoucherVoidGuard[]>();

export function registerVoucherVoidGuard(sourceType: string, guard: VoucherVoidGuard): void {
  const list = voidGuards.get(sourceType) ?? [];
  list.push(guard);
  voidGuards.set(sourceType, list);
}

/** Runs the guards of `sourceType` in registration order; the first throw aborts the void. */
export async function runVoucherVoidGuards(ctx: AccountingCtx, sourceType: string | null, sourceId: string | null): Promise<void> {
  if (!sourceType || !sourceId) return;
  for (const guard of voidGuards.get(sourceType) ?? []) {
    await guard(ctx, sourceId);
  }
}

/**
 * T-4202 D4: the generic voucher change guard. Unlike a void guard (keyed by source type), a change guard sees EVERY
 * voucher that is voided, reversed or edited, whatever its source. Banking registers one that refuses while money on
 * the voucher is matched to invoices or bills (BANKING_VOUCHER_SETTLED). Runs after the voucher row is locked and
 * before any write, inside the caller's transaction. A guard refuses by throwing.
 */
export type VoucherChangeAction = 'void' | 'reverse' | 'edit';
export type VoucherChangeGuard = (ctx: AccountingCtx, voucherId: string, action: VoucherChangeAction) => Promise<void>;

const changeGuards: VoucherChangeGuard[] = [];

export function registerVoucherChangeGuard(guard: VoucherChangeGuard): void {
  changeGuards.push(guard);
}

/** Runs every registered change guard in registration order; the first throw aborts the change. */
export async function runVoucherChangeGuards(ctx: AccountingCtx, voucherId: string, action: VoucherChangeAction): Promise<void> {
  for (const guard of changeGuards) {
    await guard(ctx, voucherId, action);
  }
}
