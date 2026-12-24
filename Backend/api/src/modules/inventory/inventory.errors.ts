import { AppError } from '../../common/errors.js';

/**
 * SQLSTATE -> typed reason for the T-1201 database guards. The services check
 * first and give the friendly error; this is the second line (the database still
 * holds if a caller bypasses the service), mapped so the caller never sees a 500.
 *
 *   BKI01  stock ledger / inventory document immutability, lines of a non-draft document
 */
interface PgError {
  code?: string;
}

export function mapInventoryDbError(err: unknown): AppError | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as PgError;
  switch (e.code) {
    case 'BKI01':
      // A bug, not a user error: the services never issue a statement the guard forbids.
      console.error('Inventory immutability guard (BKI01) fired; this is a bug.', err);
      return new AppError('INVENTORY_DOCUMENT_STATE_INVALID', { status: 'final', action: 'changed' }, { cause: err });
    default:
      return null;
  }
}

/** Runs `fn`; a known guard violation becomes its typed error, anything else is rethrown unchanged. */
export async function withInventoryErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw mapInventoryDbError(err) ?? err;
  }
}
