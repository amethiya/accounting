import { AppError } from '../../common/errors.js';
/**
 * SQLSTATE -> typed reason for the T-1001 database guards. The service checks
 * first and gives the friendly error; this is the second line (the database
 * still holds if a caller bypasses the service), mapped so no caller sees a 500.
 *
 *   BKR01 review_items state machine / identity / immutability
 *   BKR02 review history (events, comments) is append-only
 */
export declare function mapReviewDbError(err: unknown): AppError | null;
export declare function withReviewErrors<T>(fn: () => Promise<T>): Promise<T>;
