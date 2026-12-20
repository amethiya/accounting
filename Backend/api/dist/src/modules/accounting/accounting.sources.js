import { AppError } from '../../common/errors.js';
const registry = new Map();
export function registerVoucherSource(sourceType, source) {
    const existing = registry.get(sourceType);
    if (existing && existing.ownerModule !== source.ownerModule) {
        throw new Error(`Voucher source "${sourceType}" is already owned by "${existing.ownerModule}".`);
    }
    registry.set(sourceType, source);
}
export function getVoucherSource(sourceType) {
    return sourceType ? registry.get(sourceType) : undefined;
}
/** Throws unless the caller is the owning module (or the voucher has no registered owner). */
export function assertNotOwnedBySource(sourceType, viaSourceModule) {
    const source = getVoucherSource(sourceType);
    if (source && source.ownerModule !== viaSourceModule) {
        throw new AppError('ACCOUNTING_VOUCHER_OWNED_BY_SOURCE', { module: source.ownerModule });
    }
}
const voidGuards = new Map();
export function registerVoucherVoidGuard(sourceType, guard) {
    const list = voidGuards.get(sourceType) ?? [];
    list.push(guard);
    voidGuards.set(sourceType, list);
}
/** Runs the guards of `sourceType` in registration order; the first throw aborts the void. */
export async function runVoucherVoidGuards(ctx, sourceType, sourceId) {
    if (!sourceType || !sourceId)
        return;
    for (const guard of voidGuards.get(sourceType) ?? []) {
        await guard(ctx, sourceId);
    }
}
const changeGuards = [];
export function registerVoucherChangeGuard(guard) {
    changeGuards.push(guard);
}
/** Runs every registered change guard in registration order; the first throw aborts the change. */
export async function runVoucherChangeGuards(ctx, voucherId, action) {
    for (const guard of changeGuards) {
        await guard(ctx, voucherId, action);
    }
}
//# sourceMappingURL=accounting.sources.js.map