import { AppError } from '../../common/errors.js';
/** Returns the typed error for a known guard violation, or `null` for anything else. */
export declare function mapAccountingDbError(err: unknown): AppError | null;
/** Runs `fn`; a known guard violation becomes its typed error, anything else is rethrown unchanged. */
export declare function withAccountingErrors<T>(fn: () => Promise<T>): Promise<T>;
