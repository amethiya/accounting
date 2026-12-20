import { Decimal } from 'decimal.js';
import { AppError } from '../../common/errors.js';
function fixed2(value) {
    try {
        return new Decimal(value ?? '0').toFixed(2);
    }
    catch {
        return '0.00';
    }
}
/** Returns the typed error for a known guard violation, or `null` for anything else. */
export function mapAccountingDbError(err) {
    if (!err || typeof err !== 'object')
        return null;
    const e = err;
    switch (e.code) {
        case 'BKA01': {
            const [debit, credit, count] = (e.detail ?? '').split('|');
            if (count !== undefined && Number(count) < 2)
                return new AppError('ACCOUNTING_LINES_TOO_FEW', { min: 2 }, { cause: err });
            return new AppError('ACCOUNTING_UNBALANCED', { totalDebit: fixed2(debit), totalCredit: fixed2(credit) }, { cause: err });
        }
        case 'BKA02':
            return new AppError('ACCOUNTING_PERIOD_LOCKED', { lockedThrough: e.detail ?? '' }, { cause: err });
        case 'BKA03':
            // A bug, not a user error: the service never issues a statement the guard forbids.
            console.error('Accounting immutability guard (BKA03) fired; this is a bug.', err);
            return new AppError('ACCOUNTING_IMMUTABLE', undefined, { cause: err });
        case 'BKA04':
            return new AppError('ACCOUNTING_BEFORE_BOOKS_START', { booksStartDate: e.detail ?? '' }, { cause: err });
        case 'BKA05':
            return new AppError('ACCOUNTING_FY_CLOSED', { label: e.detail ?? '' }, { cause: err });
        case 'BKA07':
            return new AppError('ACCOUNTING_BOOKS_START_LOCKED', undefined, { cause: err });
        case '23505':
            if (e.constraint === 'vouchers_live_source_key')
                return new AppError('ACCOUNTING_SOURCE_ALREADY_POSTED', undefined, { cause: err });
            if (e.constraint === 'vouchers_live_reversal_key')
                return new AppError('ACCOUNTING_ALREADY_REVERSED', undefined, { cause: err });
            return null;
        default:
            return null;
    }
}
/** Runs `fn`; a known guard violation becomes its typed error, anything else is rethrown unchanged. */
export async function withAccountingErrors(fn) {
    try {
        return await fn();
    }
    catch (err) {
        if (err instanceof AppError)
            throw err;
        throw mapAccountingDbError(err) ?? err;
    }
}
//# sourceMappingURL=accounting.errors.js.map