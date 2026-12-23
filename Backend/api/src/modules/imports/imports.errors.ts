import { AppError } from '../../common/errors.js';

/** T-2101: the typed errors this module raises (reasons live in the shared catalogue). */
export const importNotFound = (): AppError<'IMPORT_NOT_FOUND'> => new AppError('IMPORT_NOT_FOUND');
export const importStateInvalid = (status: string): AppError<'IMPORT_STATE_INVALID'> => new AppError('IMPORT_STATE_INVALID', { status });
export const importVersionConflict = (): AppError<'IMPORT_VERSION_CONFLICT'> => new AppError('IMPORT_VERSION_CONFLICT');
export const importFileType = (): AppError<'IMPORT_FILE_TYPE'> =>
  new AppError('IMPORT_FILE_TYPE', undefined, { fieldIssues: { file: [{ code: 'FILE_TYPE_UNSUPPORTED' }] } });
export const importFileTooLarge = (maxBytes: number): AppError<'IMPORT_FILE_TOO_LARGE'> =>
  new AppError('IMPORT_FILE_TOO_LARGE', { maxMb: Math.round(maxBytes / 1024 / 1024) });
export const importFilesMixed = (): AppError<'IMPORT_FILES_MIXED'> => new AppError('IMPORT_FILES_MIXED');
export const importFileUnreadable = (): AppError<'IMPORT_FILE_UNREADABLE'> => new AppError('IMPORT_FILE_UNREADABLE');
export const importNothingFound = (): AppError<'IMPORT_NOTHING_FOUND'> => new AppError('IMPORT_NOTHING_FOUND');
export const importNotReady = (): AppError<'IMPORT_NOT_READY'> => new AppError('IMPORT_NOT_READY');
export const importHasProblems = (count: number): AppError<'IMPORT_HAS_PROBLEMS'> => new AppError('IMPORT_HAS_PROBLEMS', { count });
export const importOutOfDate = (): AppError<'IMPORT_OUT_OF_DATE'> => new AppError('IMPORT_OUT_OF_DATE');
