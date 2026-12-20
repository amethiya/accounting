import { AppError } from '../../common/errors.js';
export function mapBankingDbError(err) {
    if (!err || typeof err !== 'object')
        return null;
    const e = err;
    switch (e.code) {
        case 'BKS01':
            // The services never delete; reaching the guard means a bug.
            console.error('Banking no-DELETE guard (BKS01) fired.', err);
            return new AppError('BANKING_STATE_INVALID', { status: 'final', action: 'deleted' }, { cause: err });
        default:
            return null;
    }
}
/** Runs `fn`; a known guard violation becomes its typed error, anything else is rethrown unchanged. */
export async function withBankingErrors(fn) {
    try {
        return await fn();
    }
    catch (err) {
        throw mapBankingDbError(err) ?? err;
    }
}
//# sourceMappingURL=banking.errors.js.map