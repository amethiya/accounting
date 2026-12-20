import { type ReportKey } from '@books/shared';
import { AppError } from '../../common/errors.js';
/** A path or body key that is not in the shared list is a 404 `REPORTS_UNKNOWN`. */
export declare function assertKnownKey(key: string): asserts key is ReportKey;
/** A valid key with no registered definition (not built yet, or held back) is a 404 `REPORTS_NOT_AVAILABLE`. */
export declare function notAvailable(key: string): AppError;
