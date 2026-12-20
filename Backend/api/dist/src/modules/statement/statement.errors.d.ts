import { AppError } from '../../common/errors.js';
/** Small shared helpers for the Statement services (T-0402/T-0403). Errors are raised with `new AppError(reason, params)`. */
export declare function isUniqueViolation(error: unknown): boolean;
/** The upload size limit in whole megabytes, for the `maxMb` param. */
export declare const STATEMENT_MAX_FILE_MB: number;
/** `file` over the size limit; raised by the multipart reader and by the storage stream. */
export declare function fileTooLarge(): AppError;
