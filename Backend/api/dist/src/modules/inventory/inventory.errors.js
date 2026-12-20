import { AppError } from '../../common/errors.js';
export function mapInventoryDbError(err) {
    if (!err || typeof err !== 'object')
        return null;
    const e = err;
    switch (e.code) {
        case 'BKI01':
            // A bug, not a user error: the services never issue a statement the guard forbids.
            console.error('Inventory immutability guard (BKI01) fired; this is a bug.', err);
            return new AppError('INVENTORY_DOCUMENT_STATE_INVALID', { status: 'final', action: 'changed' }, { cause: err });
        default:
            return null;
    }
}
/** Runs `fn`; a known guard violation becomes its typed error, anything else is rethrown unchanged. */
export async function withInventoryErrors(fn) {
    try {
        return await fn();
    }
    catch (err) {
        throw mapInventoryDbError(err) ?? err;
    }
}
//# sourceMappingURL=inventory.errors.js.map