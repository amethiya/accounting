import { AppError } from '../../common/errors.js';

/**
 * SQLSTATE -> typed reason for the T-1601 database guards. The services check first and give the
 * friendly error; this is the second line (the database still holds if a caller bypasses the
 * service), mapped so the caller never sees a 500.
 *
 *   BKS01  a banking row was deleted (rows are released, voided or undone, never deleted)
 */
interface PgError {
  code?: string;
}

export function mapBankingDbError(err: unknown): AppError | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as PgError;
  switch (e.code) {
    case 'BKS01':
      // The services never delete; reaching the guard means a bug.
      console.error('Banking no-DELETE guard (BKS01) fired.', err);
      return new AppError('BANKING_STATE_INVALID', { status: 'final', action: 'deleted' }, { cause: err });
    default:
      return null;
  }
}

/** Runs `fn`; a known guard violation becomes its typed error, anything else is rethrown unchanged. */
export async function withBankingErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw mapBankingDbError(err) ?? err;
  }
}
