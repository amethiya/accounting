import { AppError } from '../../common/errors.js';

/**
 * SQLSTATE -> typed reason for the T-1501 database guards. The services check first and give the
 * friendly error; this is the second line (the database still holds if a caller bypasses the
 * service), mapped so the caller never sees a 500.
 *
 *   BKS01  expense immutability (posted, voided, discarded), write-once numbering and identity,
 *          lines of a non-draft expense, receipt identity and link rules
 */
interface PgError {
  code?: string;
}

export function mapExpensesDbError(err: unknown): AppError | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as PgError;
  switch (e.code) {
    case 'BKS01':
      // The services check state first; reaching the guard means a concurrent change or a bug.
      console.error('Expense immutability guard (BKS01) fired.', err);
      return new AppError('EXPENSE_STATE_INVALID', { status: 'final', action: 'changed' }, { cause: err });
    default:
      return null;
  }
}

/** Runs `fn`; a known guard violation becomes its typed error, anything else is rethrown unchanged. */
export async function withExpensesErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw mapExpensesDbError(err) ?? err;
  }
}
