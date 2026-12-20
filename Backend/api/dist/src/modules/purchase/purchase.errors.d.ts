import { AppError } from '../../common/errors.js';
export declare function mapPurchaseDbError(err: unknown): AppError | null;
/** Runs `fn`; a known guard violation becomes its typed error, anything else is rethrown unchanged. */
export declare function withPurchaseErrors<T>(fn: () => Promise<T>): Promise<T>;
/** T-4207 D2: the refusal naming the first five live dependents (drafts as "Draft") and how many more there are. `numbers` is one ", "-joined string because wire params are scalar only. */
export declare function dependentsError(documentType: string, numbers: Array<string | null>): AppError;
