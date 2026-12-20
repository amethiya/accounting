import { AppError } from '../../common/errors.js';

/**
 * SQLSTATE -> typed reason for the T-1301 database guards. The services check
 * first and give the friendly error; this is the second line (the database still
 * holds if a caller bypasses the service), mapped so the caller never sees a 500.
 *
 *   BKS01  sales document immutability (issued, posted, voided, discarded), write-once
 *          numbering and identity, lines of a non-draft document
 */
interface PgError {
  code?: string;
}

export function mapSalesDbError(err: unknown): AppError | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as PgError;
  switch (e.code) {
    case 'BKS01':
      // The services check state first; reaching the guard means a concurrent change or a bug.
      console.error('Sales immutability guard (BKS01) fired.', err);
      return new AppError('SALES_DOCUMENT_STATE_INVALID', { status: 'final', action: 'changed' }, { cause: err });
    default:
      return null;
  }
}

/** Runs `fn`; a known guard violation becomes its typed error, anything else is rethrown unchanged. */
export async function withSalesErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw mapSalesDbError(err) ?? err;
  }
}
