import { AppError } from '../../common/errors.js';
/**
 * SQLSTATE -> typed reason for the T-1801 database guards. The service checks first and gives the friendly
 * error; this is the second line, mapped so no caller sees a 500.
 *
 *   BKR03 client_request_messages is append-only (a bug if it fires)
 */
export declare function mapClientRequestDbError(err: unknown): AppError | null;
export declare function withClientRequestErrors<T>(fn: () => Promise<T>): Promise<T>;
