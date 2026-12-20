import { AppError } from '../../common/errors.js';
/**
 * SQLSTATE -> typed reason for the T-1001 database guards. The service checks
 * first and gives the friendly error; this is the second line (the database
 * still holds if a caller bypasses the service), mapped so no caller sees a 500.
 *
 *   BKR01 review_items state machine / identity / immutability
 *   BKR02 review history (events, comments) is append-only
 */
export function mapReviewDbError(err) {
    if (!err || typeof err !== 'object')
        return null;
    const e = err;
    if (e.code === 'BKR01')
        return new AppError('REVIEW_STATE_INVALID', { state: 'unknown', action: 'transition' }, { cause: err });
    if (e.code === 'BKR02') {
        console.error('Review history guard (BKR02) fired; this is a bug.', err);
        return new AppError('INTERNAL_UNEXPECTED', undefined, { cause: err });
    }
    if (e.code === '23505' && (e.constraint ?? '').startsWith('review_items')) {
        // The unique key: a second item for the same document (two first submits race past the lock only if the lock was bypassed).
        return new AppError('REVIEW_STATE_INVALID', { state: 'submitted', action: 'submit' }, { cause: err });
    }
    return null;
}
export async function withReviewErrors(fn) {
    try {
        return await fn();
    }
    catch (err) {
        if (err instanceof AppError)
            throw err;
        throw mapReviewDbError(err) ?? err;
    }
}
//# sourceMappingURL=review.errors.js.map