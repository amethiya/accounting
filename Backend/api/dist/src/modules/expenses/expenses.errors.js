import { AppError } from '../../common/errors.js';
export function mapExpensesDbError(err) {
    if (!err || typeof err !== 'object')
        return null;
    const e = err;
    switch (e.code) {
        case 'BKS01':
            // The services check state first; reaching the guard means a concurrent change or a bug.
            console.error('Expense immutability guard (BKS01) fired.', err);
            return new AppError('EXPENSE_STATE_INVALID', { status: 'final', action: 'changed' }, { cause: err });
        default:
            return null;
    }
}
/** Runs `fn`; a known guard violation becomes its typed error, anything else is rethrown unchanged. */
export async function withExpensesErrors(fn) {
    try {
        return await fn();
    }
    catch (err) {
        throw mapExpensesDbError(err) ?? err;
    }
}
//# sourceMappingURL=expenses.errors.js.map