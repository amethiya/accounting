import type { AccountingCtx } from './accounting.types.js';
/**
 * D13: the voucher-source registry. A voucher whose `source_type` is
 * registered belongs to its owning module and cannot be edited, voided or
 * reversed through the accounting routes. The owner calls `voidVoucher` with
 * `viaSourceModule` itself.
 */
interface VoucherSource {
    ownerModule: string;
}
export declare function registerVoucherSource(sourceType: string, source: VoucherSource): void;
export declare function getVoucherSource(sourceType: string | null): VoucherSource | undefined;
/** Throws unless the caller is the owning module (or the voucher has no registered owner). */
export declare function assertNotOwnedBySource(sourceType: string | null, viaSourceModule: string | undefined): void;
/**
 * T-1601 D9: the void-guard registry. A module that depends on vouchers of another module's source type
 * (banking: a bill-wise allocation against an invoice, bill or expense) registers a guard here; `voidVoucher`
 * runs every guard registered for the voucher's `source_type` right after the ownership check, inside the
 * caller's transaction. A guard refuses by throwing. Accounting imports nothing from the registering module.
 */
export type VoucherVoidGuard = (ctx: AccountingCtx, sourceId: string) => Promise<void>;
export declare function registerVoucherVoidGuard(sourceType: string, guard: VoucherVoidGuard): void;
/** Runs the guards of `sourceType` in registration order; the first throw aborts the void. */
export declare function runVoucherVoidGuards(ctx: AccountingCtx, sourceType: string | null, sourceId: string | null): Promise<void>;
/**
 * T-4202 D4: the generic voucher change guard. Unlike a void guard (keyed by source type), a change guard sees EVERY
 * voucher that is voided, reversed or edited, whatever its source. Banking registers one that refuses while money on
 * the voucher is matched to invoices or bills (BANKING_VOUCHER_SETTLED). Runs after the voucher row is locked and
 * before any write, inside the caller's transaction. A guard refuses by throwing.
 */
export type VoucherChangeAction = 'void' | 'reverse' | 'edit';
export type VoucherChangeGuard = (ctx: AccountingCtx, voucherId: string, action: VoucherChangeAction) => Promise<void>;
export declare function registerVoucherChangeGuard(guard: VoucherChangeGuard): void;
/** Runs every registered change guard in registration order; the first throw aborts the change. */
export declare function runVoucherChangeGuards(ctx: AccountingCtx, voucherId: string, action: VoucherChangeAction): Promise<void>;
export {};
