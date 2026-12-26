import type {
  ListVouchersQuery,
  VoucherDetail,
  VoucherLine,
  VoucherSnapshot,
  VoucherSummary,
  VoucherType,
  VoucherVersion,
  VoucherWarning,
} from '@books/shared';
import type { PoolClient } from 'pg';

export type { ListVouchersQuery, VoucherDetail, VoucherLine, VoucherSnapshot, VoucherSummary, VoucherType, VoucherVersion, VoucherWarning };

/** Who is acting. `userId` is required: every posted row records its maker/poster. */
export interface AccountingActor {
  userId: string;
  ip?: string;
  requestId?: string;
}

/**
 * Every engine function runs in the CALLER's transaction (T-0801 D12-1): it
 * never begins, commits or rolls back. `client` must already carry the
 * company session variables (tenancy.plugin, or a widened session).
 */
export interface AccountingCtx {
  client: PoolClient;
  companyId: string;
  actor: AccountingActor;
}

export interface VoucherLineInput {
  ledgerId: string;
  debit: string;
  credit: string;
  narration?: string | null;
  projectId?: string | null;
  costCentreId?: string | null;
}

export interface VoucherInput {
  type: VoucherType;
  /** YYYY-MM-DD */
  date: string;
  narration?: string | null;
  reference?: string | null;
  referenceDate?: string | null;
  /** 2..500 lines. */
  lines: VoucherLineInput[];
  /** Omitted = a manual voucher. */
  source?: { module: string; type: string; id: string; groupId?: string | null };
  /** Default series: `voucher.<type>`. A document module that allocated at submit passes the number here (Q-REV-03 A). */
  numbering?: { assigned: { number: string; seriesKey: string; seq: number } };
  idempotency?: { key: string; requestHash: string };
}

export interface PostOptions {
  makerUserId?: string;
  approvedBy?: string;
}

export interface AccountingSettings {
  booksStartDate: string;
  /** The day up to which nothing can change: the later of the period lock and the auditor's. */
  lockedThrough: string | null;
  /** The period lock alone, as shown and moved in Settings. */
  periodLock: string | null;
  /** T-6506: what the auditor closed. */
  auditedThrough: string | null;
}

export interface FinancialYear {
  id: string;
  startDate: string;
  endDate: string;
  label: string;
  /** Used in document numbers, e.g. `25-26`. */
  token: string;
  status: 'open' | 'closed';
}
