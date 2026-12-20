import { AppError } from '../../common/errors.js';
export declare function mapExpensesDbError(err: unknown): AppError | null;
/** Runs `fn`; a known guard violation becomes its typed error, anything else is rethrown unchanged. */
export declare function withExpensesErrors<T>(fn: () => Promise<T>): Promise<T>;
