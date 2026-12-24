import { AppError } from '../../common/errors.js';

/**
 * SQLSTATE -> typed reason for the T-1401 database guards. The services check first and give the
 * friendly error; this is the second line (the database still holds if a caller bypasses the
 * service), mapped so the caller never sees a 500.
 *
 *   BKS01  purchase document immutability (issued, posted, voided, discarded), write-once
 *          numbering and identity, lines of a non-draft document, attachment edits
 */
interface PgError {
  code?: string;
}

export function mapPurchaseDbError(err: unknown): AppError | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as PgError;
  switch (e.code) {
    case 'BKS01':
      // The services check state first; reaching the guard means a concurrent change or a bug.
      console.error('Purchase immutability guard (BKS01) fired.', err);
      return new AppError('PURCHASE_DOCUMENT_STATE_INVALID', { status: 'final', action: 'changed' }, { cause: err });
    default:
      return null;
  }
}

/** Runs `fn`; a known guard violation becomes its typed error, anything else is rethrown unchanged. */
export async function withPurchaseErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw mapPurchaseDbError(err) ?? err;
  }
}

/** T-4207 D2: the refusal naming the first five live dependents (drafts as "Draft") and how many more there are. `numbers` is one ", "-joined string because wire params are scalar only. */
export function dependentsError(documentType: string, numbers: Array<string | null>): AppError {
  const named = numbers.slice(0, 5).map((n) => n ?? 'Draft');
  return new AppError('PURCHASE_DOCUMENT_HAS_DEPENDENTS', { documentType, count: numbers.length, numbers: named.join(', '), more: Math.max(0, numbers.length - 5) });
}
