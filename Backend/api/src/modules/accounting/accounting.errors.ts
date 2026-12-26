import { Decimal } from 'decimal.js';

import { AppError } from '../../common/errors.js';

/**
 * SQLSTATE -> typed reason for the T-0801 database guards. The service checks
 * first and gives the friendly error; these are the second line (the DB still
 * holds if a caller bypasses the service), mapped so the caller never sees a 500.
 *
 *   BKA01 unbalanced   BKA02 period locked   BKA03 immutable   BKA04 before books start
 *   BKA05 FY mismatch/closed   BKA06 FY start month locked (mapped by the company profile, T-0704)
 *   BKA07 books start locked
 * DETAIL carries what the message needs (see 0011_accounting.sql).
 */
interface PgError {
  code?: string;
  detail?: string;
  constraint?: string;
}

function fixed2(value: string | undefined): string {
  try {
    return new Decimal(value ?? '0').toFixed(2);
  } catch {
    return '0.00';
  }
}

/** T-6506: the detail of a refused change names what the auditor locked, as `kind|day or name`. */
export function auditLockError(detail: string | undefined, cause: unknown): AppError {
  const at = (detail ?? '').indexOf('|');
  const [kind, what] = [(detail ?? '').slice(0, at), (detail ?? '').slice(at + 1)];
  if (kind === 'ledger') return new AppError('ACCOUNTING_AUDIT_LOCKED_LEDGER', { ledger: what }, { cause });
  if (kind === 'voucher') return new AppError('ACCOUNTING_AUDIT_LOCKED_VOUCHER', undefined, { cause });
  return new AppError('ACCOUNTING_AUDIT_LOCKED', { lockedThrough: what }, { cause });
}

/** Returns the typed error for a known guard violation, or `null` for anything else. */
export function mapAccountingDbError(err: unknown): AppError | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as PgError;
  switch (e.code) {
    case 'BKA01': {
      const [debit, credit, count] = (e.detail ?? '').split('|');
      if (count !== undefined && Number(count) < 2) return new AppError('ACCOUNTING_LINES_TOO_FEW', { min: 2 }, { cause: err });
      return new AppError('ACCOUNTING_UNBALANCED', { totalDebit: fixed2(debit), totalCredit: fixed2(credit) }, { cause: err });
    }
    case 'BKA02':
      return new AppError('ACCOUNTING_PERIOD_LOCKED', { lockedThrough: e.detail ?? '' }, { cause: err });
    case 'BKA03':
      // A bug, not a user error: the service never issues a statement the guard forbids.
      console.error('Accounting immutability guard (BKA03) fired; this is a bug.', err);
      return new AppError('ACCOUNTING_IMMUTABLE', undefined, { cause: err });
    case 'BKA04':
      return new AppError('ACCOUNTING_BEFORE_BOOKS_START', { booksStartDate: e.detail ?? '' }, { cause: err });
    case 'BKA05':
      return new AppError('ACCOUNTING_FY_CLOSED', { label: e.detail ?? '' }, { cause: err });
    case 'BKA07':
      return new AppError('ACCOUNTING_BOOKS_START_LOCKED', undefined, { cause: err });
    case 'BKA08':
      return auditLockError(e.detail, err);
    case '23505':
      if (e.constraint === 'vouchers_live_source_key') return new AppError('ACCOUNTING_SOURCE_ALREADY_POSTED', undefined, { cause: err });
      if (e.constraint === 'vouchers_live_reversal_key') return new AppError('ACCOUNTING_ALREADY_REVERSED', undefined, { cause: err });
      return null;
    default:
      return null;
  }
}

/** Runs `fn`; a known guard violation becomes its typed error, anything else is rethrown unchanged. */
export async function withAccountingErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw mapAccountingDbError(err) ?? err;
  }
}
