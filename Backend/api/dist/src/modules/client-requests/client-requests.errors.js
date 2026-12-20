import { AppError } from '../../common/errors.js';
/**
 * SQLSTATE -> typed reason for the T-1801 database guards. The service checks first and gives the friendly
 * error; this is the second line, mapped so no caller sees a 500.
 *
 *   BKR03 client_request_messages is append-only (a bug if it fires)
 */
export function mapClientRequestDbError(err) {
    if (!err || typeof err !== 'object')
        return null;
    const e = err;
    if (e.code === 'BKR03') {
        console.error('Client request history guard (BKR03) fired; this is a bug.', err);
        return new AppError('INTERNAL_UNEXPECTED', undefined, { cause: err });
    }
    if (e.code === '23505' && (e.constraint ?? '').startsWith('client_requests_company_seq')) {
        // Two raises raced past the advisory lock only if the lock was bypassed.
        return new AppError('CLIENT_REQUEST_VERSION_CONFLICT', undefined, { cause: err });
    }
    return null;
}
export async function withClientRequestErrors(fn) {
    try {
        return await fn();
    }
    catch (err) {
        if (err instanceof AppError)
            throw err;
        throw mapClientRequestDbError(err) ?? err;
    }
}
//# sourceMappingURL=client-requests.errors.js.map