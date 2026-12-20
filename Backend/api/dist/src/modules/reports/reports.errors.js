import { isReportKey } from '@books/shared';
import { AppError } from '../../common/errors.js';
/** A path or body key that is not in the shared list is a 404 `REPORTS_UNKNOWN`. */
export function assertKnownKey(key) {
    if (!isReportKey(key))
        throw new AppError('REPORTS_UNKNOWN', { key });
}
/** A valid key with no registered definition (not built yet, or held back) is a 404 `REPORTS_NOT_AVAILABLE`. */
export function notAvailable(key) {
    return new AppError('REPORTS_NOT_AVAILABLE', { key });
}
//# sourceMappingURL=reports.errors.js.map