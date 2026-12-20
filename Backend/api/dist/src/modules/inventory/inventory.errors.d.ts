import { AppError } from '../../common/errors.js';
export declare function mapInventoryDbError(err: unknown): AppError | null;
/** Runs `fn`; a known guard violation becomes its typed error, anything else is rethrown unchanged. */
export declare function withInventoryErrors<T>(fn: () => Promise<T>): Promise<T>;
