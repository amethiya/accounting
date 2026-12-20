import type { Paginated, VoucherStatus, VoucherType } from '@books/shared';
import type { PoolClient } from 'pg';
import { type NormalisedLine } from './accounting.rules.js';
import type { AccountingSettings, FinancialYear, ListVouchersQuery, VoucherSnapshot } from './accounting.types.js';
/**
 * Raw, parameterised SQL for the accounting tables (T-0801). Business rules
 * live in the service; this file only reads and writes. Every statement carries
 * an explicit `company_id` (HANDOFF §9.8) on top of forced RLS. Dates are cast
 * to text in SQL so a `date` is never turned into a JS Date (timezone drift);
 * NUMERIC is read as text (HANDOFF §9.7).
 */
export interface VoucherRow {
    id: string;
    companyId: string;
    financialYearId: string;
    type: VoucherType;
    status: VoucherStatus;
    date: string;
    number: string | null;
    numberSeq: string | null;
    seriesKey: string | null;
    narration: string | null;
    reference: string | null;
    referenceDate: string | null;
    version: number;
    sourceModule: string;
    sourceType: string | null;
    sourceId: string | null;
    sourceGroupId: string | null;
    reversesVoucherId: string | null;
    idempotencyHash: string | null;
    createdBy: string;
    createdAt: string;
    postedBy: string | null;
    postedAt: string | null;
    approvedBy: string | null;
    voidedBy: string | null;
    voidedAt: string | null;
    voidReason: string | null;
}
export declare function findVoucher(client: PoolClient, companyId: string, id: string, forUpdate?: boolean): Promise<VoucherRow | null>;
export declare function findVoucherByIdempotencyKey(client: PoolClient, companyId: string, key: string): Promise<VoucherRow | null>;
export declare function findPostedBySource(client: PoolClient, companyId: string, sourceType: string, sourceId: string): Promise<VoucherRow | null>;
export declare function findLiveReversal(client: PoolClient, companyId: string, voucherId: string): Promise<VoucherRow | null>;
export interface InsertVoucherInput {
    companyId: string;
    financialYearId: string;
    type: VoucherType;
    status: 'draft' | 'posted';
    date: string;
    number: string | null;
    numberSeq: number | null;
    seriesKey: string | null;
    narration: string | null;
    reference: string | null;
    referenceDate: string | null;
    sourceModule: string;
    sourceType: string | null;
    sourceId: string | null;
    sourceGroupId: string | null;
    reversesVoucherId: string | null;
    idempotencyKey: string | null;
    idempotencyHash: string | null;
    createdBy: string;
    postedBy: string | null;
    approvedBy: string | null;
}
export declare function insertVoucher(client: PoolClient, input: InsertVoucherInput): Promise<VoucherRow>;
export interface UpdateHeaderInput {
    type?: VoucherType;
    financialYearId?: string;
    date: string;
    narration: string | null;
    reference: string | null;
    referenceDate: string | null;
    updatedBy: string;
}
/** Edits a draft or posted voucher's header and bumps its version. */
export declare function updateVoucherHeader(client: PoolClient, companyId: string, id: string, patch: UpdateHeaderInput): Promise<VoucherRow>;
export interface PostDraftInput {
    number: string;
    numberSeq: number;
    seriesKey: string;
    postedBy: string;
    approvedBy: string | null;
}
export declare function markDraftPosted(client: PoolClient, companyId: string, id: string, input: PostDraftInput): Promise<VoucherRow>;
export declare function markDiscarded(client: PoolClient, companyId: string, id: string, userId: string): Promise<VoucherRow>;
export declare function markVoided(client: PoolClient, companyId: string, id: string, userId: string, reason: string): Promise<VoucherRow>;
export interface LineRow {
    id: string;
    lineNo: number;
    ledgerId: string;
    debit: string;
    credit: string;
    narration: string | null;
    projectId: string | null;
    costCentreId: string | null;
}
export declare function listCurrentLines(client: PoolClient, companyId: string, voucherId: string): Promise<LineRow[]>;
export declare function insertLines(client: PoolClient, companyId: string, voucherId: string, voucherVersion: number, lines: NormalisedLine[]): Promise<void>;
/** D2: lines are never updated or deleted, only superseded. */
export declare function supersedeCurrentLines(client: PoolClient, companyId: string, voucherId: string): Promise<void>;
export declare function insertVersion(client: PoolClient, input: {
    companyId: string;
    voucherId: string;
    version: number;
    event: 'posted' | 'edited' | 'voided' | 'reversed';
    snapshot: VoucherSnapshot;
    reason: string | null;
    actorId: string;
}): Promise<void>;
export interface VersionRow {
    id: string;
    voucherId: string;
    version: number;
    event: 'posted' | 'edited' | 'voided' | 'reversed';
    snapshot: VoucherSnapshot;
    reason: string | null;
    actorId: string;
    createdAt: string;
}
export declare function listVersions(client: PoolClient, companyId: string, voucherId: string): Promise<VersionRow[]>;
export interface VoucherListRow {
    id: string;
    type: VoucherType;
    status: VoucherStatus;
    date: string;
    number: string | null;
    narration: string | null;
    reference: string | null;
    total: string;
    version: number;
    sourceModule: string;
    sourceType: string | null;
    financialYearId: string;
    createdAt: string;
    postedAt: string | null;
}
export declare function listVouchers(client: PoolClient, companyId: string, query: ListVouchersQuery): Promise<Paginated<VoucherListRow>>;
/** `companies.financial_year_start_month`: a single-column read (accounting never imports tenancy). */
export declare function getFyStartMonth(client: PoolClient, companyId: string): Promise<number>;
/** Today in the books' timezone (India), as YYYY-MM-DD. */
export declare function today(client: PoolClient): Promise<string>;
export declare function findSettings(client: PoolClient, companyId: string, forUpdate?: boolean): Promise<AccountingSettings | null>;
export declare function insertSettingsIfAbsent(client: PoolClient, companyId: string, booksStartDate: string): Promise<void>;
export declare function updateBooksStart(client: PoolClient, companyId: string, date: string, userId: string): Promise<void>;
export declare function updateLockedThrough(client: PoolClient, companyId: string, date: string | null, userId: string): Promise<void>;
/** Inserts the FY if absent (concurrent callers are safe) and returns it. */
export declare function ensureFinancialYearRow(client: PoolClient, companyId: string, fy: {
    startDate: string;
    endDate: string;
    label: string;
    token: string;
}): Promise<FinancialYear>;
export declare function findFinancialYearById(client: PoolClient, companyId: string, id: string, token: string): Promise<FinancialYear | null>;
/** T-1202: every financial-year row of the company, oldest first. */
export declare function listFinancialYears(client: PoolClient, companyId: string, startMonth: number): Promise<FinancialYear[]>;
/** Read-only lookup for the dry run (`validateVoucher` writes nothing). */
export declare function findFinancialYearByStart(client: PoolClient, companyId: string, fy: {
    startDate: string;
    token: string;
}): Promise<FinancialYear | null>;
/**
 * D3: fire the deferred balance triggers now, inside the service call, so an
 * unbalanced voucher is a typed error and not a COMMIT failure; then defer
 * them again so a second voucher in the same transaction is not tripped by
 * its own first line.
 */
export declare function checkBalanceNow(client: PoolClient): Promise<void>;
export interface VoucherRef {
    id: string;
    type: VoucherRow['type'];
    status: VoucherRow['status'];
    number: string | null;
    version: number;
}
/** The few fields another module shows next to its own row (T-0803). Missing ids are absent. */
export declare function findVoucherRefs(client: PoolClient, companyId: string, ids: string[]): Promise<VoucherRef[]>;
/** `key -> ledger id` for the requested keys that are already provisioned. */
export declare function getLedgerDefaults(client: PoolClient, companyId: string, keys: readonly string[]): Promise<Map<string, string>>;
/** Serialises concurrent first-use provisioning for one company; released at COMMIT or ROLLBACK. */
export declare function lockLedgerDefaults(client: PoolClient, companyId: string): Promise<void>;
export declare function insertLedgerDefault(client: PoolClient, companyId: string, key: string, ledgerId: string, userId: string | null): Promise<void>;
/** One posted voucher's net effect on one ledger (T-1607 D1): debit minus credit over its current lines. */
export interface LedgerVoucherNet {
    voucherId: string;
    number: string | null;
    type: string;
    date: string;
    reference: string | null;
    referenceDate: string | null;
    narration: string | null;
    /** Σ debit − Σ credit on the ledger; money in (a debit to a bank ledger) is positive. */
    amount: string;
    sourceModule: string;
    sourceType: string | null;
    sourceId: string | null;
}
/**
 * Posted vouchers with current lines on `ledgerId`, one row each, zero nets omitted. Either a date window (`to`, `from`)
 * or an explicit `voucherIds` set. Read-only, company-filtered; oldest first, capped by `limit`.
 */
export declare function listLedgerVoucherNets(client: PoolClient, companyId: string, ledgerId: string, opts: {
    to?: string;
    from?: string;
    voucherIds?: string[];
    limit?: number;
}): Promise<LedgerVoucherNet[]>;
export interface SettleableVoucherRow {
    id: string;
    number: string | null;
    date: string;
    voucherType: VoucherType;
    status: VoucherRow['status'];
    sourceType: string | null;
    sourceId: string | null;
    reversed: boolean;
    narration: string | null;
    lines: {
        lineNo: number;
        ledgerId: string;
        debit: string;
        credit: string;
    }[];
}
export declare function findSettleableVoucher(client: PoolClient, companyId: string, id: string, forUpdate: boolean): Promise<SettleableVoucherRow | null>;
export declare function listSettleableVouchers(client: PoolClient, companyId: string, filter: {
    ledgerIds: string[];
    from?: string;
    to?: string;
    voucherIds?: string[];
}): Promise<SettleableVoucherRow[]>;
