import { isReportKey, type ReportKey } from '@books/shared';

import { AppError } from '../../common/errors.js';

/** A path or body key that is not in the shared list is a 404 `REPORTS_UNKNOWN`. */
export function assertKnownKey(key: string): asserts key is ReportKey {
  if (!isReportKey(key)) throw new AppError('REPORTS_UNKNOWN', { key });
}

/** A valid key with no registered definition (not built yet, or held back) is a 404 `REPORTS_NOT_AVAILABLE`. */
export function notAvailable(key: string): AppError {
  return new AppError('REPORTS_NOT_AVAILABLE', { key });
}
