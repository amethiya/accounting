import {
  DAY_BOOK_MAX_DAYS,
  PNL_MAX_MONTH_COLUMNS,
  VOUCHER_REGISTER_MAX_DAYS,
  type BankBookQuery,
  type CashBankBookResponse,
  type CashBookQuery,
  type VoucherRegisterQuery,
  type VoucherRegisterResponse,
  LEDGER_BALANCE_SORTS,
  VOUCHER_LIST_SORTS,
  type AccountingSettingsView,
  type BalanceView,
  type DayBookQuery,
  type DayBookResponse,
  type FinancialYearView,
  type LedgerBalancesQuery,
  type LedgerBalancesResponse,
  type LedgerStatementQuery,
  type LedgerStatementResponse,
  type Paginated,
  type BalanceSheetQuery,
  type BalanceSheetResponse,
  type ProfitAndLossQuery,
  type ProfitAndLossResponse,
  type ReportWarning,
  type FinancialStatementColumn,
  type FinancialStatementRow,
  type TrialBalanceQuery,
  TRIAL_BALANCE_STOCK_ROW_ID,
  type TrialBalanceResponse,
  type UserRef,
  type VoucherDetailView,
  type VoucherLineView,
  type VoucherListQuery,
  type VoucherSummaryView,
  type VoucherVersionView,
  type VoucherWriteView,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { peekLedgerDefaults } from './accounting.ledger-defaults.js';
import * as reports from './accounting.reports.repository.js';
import * as repo from './accounting.repository.js';
import { reviewHeads } from './accounting.review.js';
import { financialYearOf, addDays, isValidIsoDate } from './accounting.rules.js';
import { getVoucherSource } from './accounting.sources.js';
import { cachedStock } from './accounting.stock-valuer.js';
import type { AccountingCtx, VoucherDetail, VoucherWarning } from './accounting.types.js';
import { AppError } from '../../common/errors.js';
import { escapeLike } from '../../lib/sql.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * The read side of the accounting API (T-0802): voucher views with names
 * attached, the day book, a ledger statement, ledger balances and the trial
 * balance. Money is decimal.js here and a NUMERIC string at the edges
 * (HANDOFF §9.7). The service takes no permission decisions: the routes do.
 */

const ZERO = new Decimal(0);

// ----------------------------------------------------------------- helpers

/** A signed amount (debit positive) as an unsigned amount and its side. Zero is shown as 0.00 Dr. */
export function toBalance(signed: Decimal): BalanceView {
  return { amount: signed.abs().toFixed(2), side: signed.isNegative() ? 'cr' : 'dr' };
}

export function signedOpening(amount: string, drCr: 'dr' | 'cr'): Decimal {
  const value = new Decimal(amount);
  return drCr === 'dr' ? value : value.negated();
}

function net(debit: string | undefined, credit: string | undefined): Decimal {
  return new Decimal(debit ?? '0').minus(credit ?? '0');
}

function daysBetween(from: string, to: string): number {
  const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(from)!;
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(to)!;
  return Math.round((Date.UTC(+b[1]!, +b[2]! - 1, +b[3]!) - Date.UTC(+a[1]!, +a[2]! - 1, +a[3]!)) / 86_400_000);
}

/** Both dates real, `dateFrom <= dateTo`. Field issues name the offending field. */
function assertRange(dateFrom: string, dateTo: string): void {
  const issues: Record<string, { code: 'DATE_INVALID' | 'DATE_RANGE_INVALID' }[]> = {};
  if (!isValidIsoDate(dateFrom)) issues.dateFrom = [{ code: 'DATE_INVALID' }];
  if (!isValidIsoDate(dateTo)) issues.dateTo = [{ code: 'DATE_INVALID' }];
  if (Object.keys(issues).length === 0 && dateFrom > dateTo) issues.dateTo = [{ code: 'DATE_RANGE_INVALID' }];
  if (Object.keys(issues).length > 0) throw new AppError('ACCOUNTING_RANGE_INVALID', undefined, { fieldIssues: issues });
}

export { financialYearOf };

export interface Books {
  startMonth: number;
  booksStartDate: string;
  lockedThrough: string | null;
  periodLock: string | null;
  today: string;
  /** Start of the financial year that holds the books start date: the only one where Masters openings count for P&L ledgers. */
  firstFyStart: string;
}

export async function loadBooks(ctx: AccountingCtx): Promise<Books> {
  const settings = await repo.findSettings(ctx.client, ctx.companyId);
  if (!settings) throw new Error('accounting_settings row missing: company was not provisioned.');
  const startMonth = await repo.getFyStartMonth(ctx.client, ctx.companyId);
  return {
    startMonth,
    booksStartDate: settings.booksStartDate,
    lockedThrough: settings.lockedThrough,
    periodLock: settings.periodLock,
    today: await repo.today(ctx.client),
    firstFyStart: financialYearOf(settings.booksStartDate, startMonth).startDate,
  };
}

const isPnl = (nature: string): boolean => nature === 'income' || nature === 'expense';

async function userRefs(ctx: AccountingCtx, ids: (string | null)[]): Promise<(id: string | null) => UserRef | null> {
  const names = await reports.listUserNames(ctx.client, ids.filter((x): x is string => x !== null));
  return (id) => (id === null ? null : { userId: id, fullName: names.get(id) ?? '' });
}

// ---------------------------------------------------------------- vouchers

function sourceOf(row: { sourceModule: string; sourceType: string | null; sourceId: string | null; sourceGroupId: string | null }) {
  return row.sourceType
    ? { module: row.sourceModule, type: row.sourceType, id: row.sourceId, groupId: row.sourceGroupId }
    : null;
}

type ReviewHeadMap = Awaited<ReturnType<typeof reviewHeads>>;

function reviewOf(heads: ReviewHeadMap, voucherId: string): VoucherSummaryView['review'] {
  const h = heads.get(voucherId);
  return h ? { itemId: h.itemId, state: h.state as NonNullable<VoucherSummaryView['review']>['state'], version: h.version } : null;
}

function summaryOf(row: reports.VoucherListRow, who: (id: string | null) => UserRef | null, heads?: ReviewHeadMap): VoucherSummaryView {
  return {
    id: row.id,
    type: row.type as VoucherSummaryView['type'],
    status: row.status as VoucherSummaryView['status'],
    number: row.number,
    date: row.date,
    narration: row.narration,
    reference: row.reference,
    amount: row.amount,
    source: sourceOf(row),
    reversesVoucherId: row.reversesVoucherId,
    reversedByVoucherId: row.reversedByVoucherId,
    createdBy: who(row.createdBy)!,
    postedAt: row.postedAt,
    version: row.version,
    ...(heads ? { review: reviewOf(heads, row.id) } : {}),
  };
}

function orderByOf(sort: string | undefined): string {
  if (!sort) return 'v.voucher_date DESC, v.created_at DESC, v.id';
  const [field, dir] = sort.split(':');
  const column = field === 'date' ? 'v.voucher_date' : field === 'number' ? 'v.number' : field === 'createdAt' ? 'v.created_at' : undefined;
  if (!column || (dir !== 'asc' && dir !== 'desc')) {
    throw new AppError(
      'REQUEST_SORT_FIELD_INVALID',
      { field: sort, allowed: VOUCHER_LIST_SORTS.join(', ') },
      { fieldIssues: { sort: [{ code: 'OPTION_INVALID' }] } },
    );
  }
  return `${column} ${dir.toUpperCase()}${field === 'number' ? ' NULLS LAST' : ''}, v.id`;
}

export async function listVouchers(ctx: AccountingCtx, query: VoucherListQuery): Promise<Paginated<VoucherSummaryView>> {
  if (query.dateFrom && query.dateTo) assertRange(query.dateFrom, query.dateTo);
  const orderBy = orderByOf(query.sort);
  const statuses = query.status === 'all' ? ['draft', 'posted', 'voided', 'discarded'] : [query.status];
  const { rows, total } = await reports.listVoucherRows(
    ctx.client,
    ctx.companyId,
    {
      statuses,
      type: query.type,
      dateFrom: query.dateFrom,
      dateTo: query.dateTo,
      ledgerId: query.ledgerId,
      searchPattern: query.search ? escapeLike(query.search) : undefined,
    },
    orderBy,
    query.page,
    query.pageSize,
  );
  const who = await userRefs(ctx, rows.map((r) => r.createdBy));
  const heads = await reviewHeads(ctx.client, ctx.companyId, rows.map((r) => r.id));
  return {
    data: rows.map((r) => summaryOf(r, who, heads)),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

interface LedgerNames {
  get(id: string): { name: string; groupName: string };
}

async function ledgerNames(ctx: AccountingCtx, ids: string[]): Promise<LedgerNames> {
  const found = await mastersService.listReportLedgers(ctx.client, ctx.companyId, [...new Set(ids)]);
  const map = new Map(found.map((l) => [l.id, { name: l.name, groupName: l.groupName }]));
  return { get: (id) => map.get(id) ?? { name: '', groupName: '' } };
}

function lineViewOf(
  l: { lineNo: number; ledgerId: string; debit: string; credit: string; narration: string | null; projectId: string | null; costCentreId: string | null },
  names: LedgerNames,
): VoucherLineView {
  const ledger = names.get(l.ledgerId);
  return {
    lineNo: l.lineNo,
    ledger: { id: l.ledgerId, name: ledger.name, groupName: ledger.groupName },
    debit: l.debit,
    credit: l.credit,
    narration: l.narration,
    projectId: l.projectId,
    costCentreId: l.costCentreId,
  };
}

/** Voucher lines with their ledgers' names, for a record that is not a voucher yet (T-6504). */
export async function lineViews(ctx: AccountingCtx, lines: Parameters<typeof lineViewOf>[0][]): Promise<VoucherLineView[]> {
  const names = await ledgerNames(ctx, lines.map((l) => l.ledgerId));
  return lines.map((l) => lineViewOf(l, names));
}

/** Builds the full voucher view from an engine detail. `books` is passed in when the caller already has it. */
export async function detailView(ctx: AccountingCtx, detail: VoucherDetail, books?: Books): Promise<VoucherDetailView> {
  const b = books ?? (await loadBooks(ctx));
  const reversal = await repo.findLiveReversal(ctx.client, ctx.companyId, detail.id);
  const names = await ledgerNames(ctx, detail.lines.map((l) => l.ledgerId));
  const who = await userRefs(ctx, [detail.createdBy, detail.approvedBy, detail.voidedBy]);
  const owner = getVoucherSource(detail.sourceType)?.ownerModule ?? null;
  const audited = await repo.isAudited(ctx.client, ctx.companyId, detail.id);
  const locked = audited || (b.lockedThrough !== null && detail.date <= b.lockedThrough);
  return {
    id: detail.id,
    type: detail.type,
    status: detail.status,
    number: detail.number,
    date: detail.date,
    narration: detail.narration,
    reference: detail.reference,
    amount: detail.total,
    source: sourceOf(detail),
    reversesVoucherId: detail.reversesVoucherId,
    reversedByVoucherId: reversal?.id ?? null,
    createdBy: who(detail.createdBy)!,
    postedAt: detail.postedAt,
    version: detail.version,
    review: reviewOf(await reviewHeads(ctx.client, ctx.companyId, [detail.id]), detail.id),
    referenceDate: detail.referenceDate,
    lines: detail.lines.map((l) => lineViewOf(l, names)),
    approvedBy: who(detail.approvedBy),
    voidedBy: who(detail.voidedBy),
    voidedAt: detail.voidedAt,
    voidReason: detail.voidReason,
    editable: (detail.status === 'draft' || detail.status === 'posted') && owner === null && reversal === null && !locked,
    ownerModule: owner,
    audited,
  };
}

/** Non-blocking warnings for a voucher just written (T-0801 D8 / open questions Q-ACC-24, Q-ACC-25). */
export async function warningsFor(ctx: AccountingCtx, detail: VoucherDetail, today?: string): Promise<VoucherWarning[]> {
  const warnings: VoucherWarning[] = [];
  const now = today ?? (await repo.today(ctx.client));
  if (detail.date > now) warnings.push({ code: 'DATE_IN_FUTURE' });
  if (detail.type === 'journal') {
    const ledgers = await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [...new Set(detail.lines.map((l) => l.ledgerId))]);
    if (ledgers.some((l) => l.isCashOrBank)) warnings.push({ code: 'JOURNAL_TOUCHES_CASH_BANK' });
  }
  return warnings;
}

export async function writeView(ctx: AccountingCtx, detail: VoucherDetail): Promise<VoucherWriteView> {
  const books = await loadBooks(ctx);
  return { ...(await detailView(ctx, detail, books)), warnings: await warningsFor(ctx, detail, books.today) };
}

export async function getVoucherView(ctx: AccountingCtx, id: string): Promise<VoucherDetailView> {
  const row = await repo.findVoucher(ctx.client, ctx.companyId, id);
  if (!row) throw new AppError('ACCOUNTING_VOUCHER_NOT_FOUND');
  const lines = await repo.listCurrentLines(ctx.client, ctx.companyId, id);
  const total = lines.reduce((sum, l) => sum.plus(l.debit), ZERO);
  return detailView(ctx, {
    id: row.id,
    type: row.type,
    status: row.status,
    date: row.date,
    number: row.number,
    narration: row.narration,
    reference: row.reference,
    total: total.toFixed(2),
    version: row.version,
    sourceModule: row.sourceModule,
    sourceType: row.sourceType,
    financialYearId: row.financialYearId,
    createdAt: row.createdAt,
    postedAt: row.postedAt,
    referenceDate: row.referenceDate,
    sourceId: row.sourceId,
    sourceGroupId: row.sourceGroupId,
    reversesVoucherId: row.reversesVoucherId,
    createdBy: row.createdBy,
    postedBy: row.postedBy,
    approvedBy: row.approvedBy,
    voidedBy: row.voidedBy,
    voidedAt: row.voidedAt,
    voidReason: row.voidReason,
    lines: lines.map((l) => ({ ...l })),
  });
}

/** Status and type of one voucher, so a route can pick the right permission and input before it writes. */
export async function getVoucherHead(
  ctx: AccountingCtx,
  id: string,
): Promise<{ status: string; type: VoucherDetail['type']; sourceType: string | null }> {
  const row = await repo.findVoucher(ctx.client, ctx.companyId, id);
  if (!row) throw new AppError('ACCOUNTING_VOUCHER_NOT_FOUND');
  return { status: row.status, type: row.type, sourceType: row.sourceType };
}

export async function getHistoryView(ctx: AccountingCtx, id: string): Promise<VoucherVersionView[]> {
  const row = await repo.findVoucher(ctx.client, ctx.companyId, id);
  if (!row) throw new AppError('ACCOUNTING_VOUCHER_NOT_FOUND');
  const versions = await repo.listVersions(ctx.client, ctx.companyId, id);
  const reversal = await repo.findLiveReversal(ctx.client, ctx.companyId, id);
  const names = await ledgerNames(ctx, versions.flatMap((v) => v.snapshot.lines.map((l) => l.ledgerId)));
  const who = await userRefs(ctx, versions.map((v) => v.actorId));
  return versions.map((v) => ({
    version: v.version,
    event: v.event,
    at: v.createdAt,
    actor: who(v.actorId)!,
    reason: v.reason,
    reversesVoucherId: v.snapshot.reversesVoucherId,
    reversedByVoucherId: reversal?.id ?? null,
    snapshot: {
      date: v.snapshot.date,
      narration: v.snapshot.narration,
      reference: v.snapshot.reference,
      referenceDate: v.snapshot.referenceDate,
      lines: v.snapshot.lines.map((l) => ({
        ledgerId: l.ledgerId,
        ledgerName: names.get(l.ledgerId).name,
        debit: l.debit,
        credit: l.credit,
        narration: l.narration,
      })),
    },
  }));
}

// ----------------------------------------------------------------- settings

export async function getSettingsView(ctx: AccountingCtx): Promise<AccountingSettingsView> {
  const b = await loadBooks(ctx);
  const fy = financialYearOf(b.today, b.startMonth);
  return {
    booksStartDate: b.booksStartDate,
    lockedThrough: b.periodLock,
    financialYearStartMonth: b.startMonth,
    hasPostedVouchers: await reports.hasPostedVouchers(ctx.client, ctx.companyId),
    currentFinancialYear: { label: fy.label, startDate: fy.startDate, endDate: fy.endDate },
  };
}

export async function listFinancialYears(ctx: AccountingCtx): Promise<FinancialYearView[]> {
  return reports.listFinancialYears(ctx.client, ctx.companyId);
}

// ----------------------------------------------------------------- day book

export async function dayBook(ctx: AccountingCtx, query: DayBookQuery): Promise<DayBookResponse> {
  assertRange(query.dateFrom, query.dateTo);
  if (daysBetween(query.dateFrom, query.dateTo) + 1 > DAY_BOOK_MAX_DAYS) {
    throw new AppError('ACCOUNTING_RANGE_TOO_LONG', { maxDays: DAY_BOOK_MAX_DAYS }, { fieldIssues: { dateTo: [{ code: 'TOO_LARGE' }] } });
  }
  const { rows, total } = await reports.listVoucherRows(
    ctx.client,
    ctx.companyId,
    {
      statuses: query.includeVoided ? ['posted', 'voided'] : ['posted'],
      type: query.type,
      dateFrom: query.dateFrom,
      dateTo: query.dateTo,
    },
    'v.voucher_date, v.created_at, v.id',
    query.page,
    query.pageSize,
  );
  const lines = await reports.listCurrentLinesFor(ctx.client, ctx.companyId, rows.map((r) => r.id));
  const names = await ledgerNames(ctx, lines.map((l) => l.ledgerId));
  const who = await userRefs(ctx, rows.map((r) => r.createdBy));
  const byVoucher = new Map<string, VoucherLineView[]>();
  for (const l of lines) {
    const list = byVoucher.get(l.voucherId) ?? [];
    list.push(lineViewOf(l, names));
    byVoucher.set(l.voucherId, list);
  }
  const totals = await reports.postedTotals(ctx.client, ctx.companyId, { dateFrom: query.dateFrom, dateTo: query.dateTo, type: query.type });
  return {
    data: rows.map((r) => ({ ...summaryOf(r, who), lines: byVoucher.get(r.id) ?? [] })),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    totals: { debit: new Decimal(totals.debit).toFixed(2), credit: new Decimal(totals.credit).toFixed(2) },
  };
}

// ----------------------------------------------------------------- balances

/**
 * D5: the balance of one ledger. Asset and liability ledgers carry forward: the
 * Masters opening plus every posted line up to `to`. Income and expense ledgers
 * restart at each FY start: the Masters opening counts only in the first FY, and
 * only lines from the FY start of `anchor` onwards count.
 */
function balanceOver(
  ledger: { nature: string; openingBalance: string; openingDrCr: 'dr' | 'cr' },
  sums: reports.LedgerSums | undefined,
  fy: { start: string; isFirst: boolean },
): Decimal {
  const opening = signedOpening(ledger.openingBalance, ledger.openingDrCr);
  if (isPnl(ledger.nature)) {
    return (fy.isFirst ? opening : ZERO).plus(net(sums?.debitSince, sums?.creditSince));
  }
  return opening.plus(net(sums?.debitAll, sums?.creditAll));
}

/** Sums for "everything before `date`", plus since the FY start of `date` (null when the FY starts on `date` itself). */
async function sumsBefore(ctx: AccountingCtx, date: string, fyStart: string): Promise<Map<string, reports.LedgerSums>> {
  const to = addDays(date, -1);
  return reports.sumByLedger(ctx.client, ctx.companyId, { to, since: to >= fyStart ? fyStart : null });
}

export async function ledgerStatement(ctx: AccountingCtx, ledgerId: string, query: LedgerStatementQuery): Promise<LedgerStatementResponse> {
  assertRange(query.dateFrom, query.dateTo);
  const [ledger] = await mastersService.listReportLedgers(ctx.client, ctx.companyId, [ledgerId]);
  if (!ledger) throw new AppError('MASTERS_LEDGER_NOT_FOUND');
  const b = await loadBooks(ctx);
  const pnl = isPnl(ledger.nature);

  const fromFy = financialYearOf(query.dateFrom, b.startMonth);
  const toFy = financialYearOf(query.dateTo, b.startMonth);
  const beforeSums = (await sumsBefore(ctx, query.dateFrom, fromFy.startDate)).get(ledgerId);
  const opening = balanceOver(ledger, beforeSums, { start: fromFy.startDate, isFirst: fromFy.startDate <= b.firstFyStart });

  const closingSums = (
    await reports.sumByLedger(ctx.client, ctx.companyId, { to: query.dateTo, since: toFy.startDate, ledgerId })
  ).get(ledgerId);
  const closing = balanceOver(ledger, closingSums, { start: toFy.startDate, isFirst: toFy.startDate <= b.firstFyStart });

  const movement = (await reports.movementByLedger(ctx.client, ctx.companyId, { from: query.dateFrom, to: query.dateTo, ledgerId })).get(ledgerId);

  const { rows, total } = await reports.listStatementRows(ctx.client, ctx.companyId, {
    ledgerId,
    from: query.dateFrom,
    to: query.dateTo,
    restartPerFy: pnl,
    page: query.page,
    pageSize: query.pageSize,
  });
  const rowCount = total > 0 ? total : await reports.countStatementRows(ctx.client, ctx.companyId, { ledgerId, from: query.dateFrom, to: query.dateTo });

  const counterNames = await ledgerNames(ctx, rows.flatMap((r) => r.counterLedgerIds));
  // Running balance = the opening of the partition + the window sum. For an income or expense
  // ledger each FY is its own partition: the range's first FY starts at `opening`; a later one
  // starts at zero, or at the Masters opening when it is the books' first FY (D5).
  const masterOpening = signedOpening(ledger.openingBalance, ledger.openingDrCr);
  const partitionBase = (date: string): Decimal => {
    if (!pnl || date <= fromFy.endDate) return opening;
    return financialYearOf(date, b.startMonth).startDate === b.firstFyStart ? masterOpening : ZERO;
  };
  const data = rows.map((r) => {
    const base = partitionBase(r.date);
    return {
      voucherId: r.voucherId,
      date: r.date,
      type: r.type as LedgerStatementResponse['data'][number]['type'],
      number: r.number,
      counterLedgers: r.counterLedgerIds.map((id) => ({ id, name: counterNames.get(id).name })),
      counterLedgerCount: r.counterLedgerCount,
      narration: r.narration,
      debit: new Decimal(r.debit).toFixed(2),
      credit: new Decimal(r.credit).toFixed(2),
      signedBalance: base.plus(r.cumulative),
      net: new Decimal(r.debit).minus(r.credit),
    };
  });
  const first = data[0];
  const pageOpening = first ? first.signedBalance.minus(first.net) : query.page === 1 ? opening : closing;

  return {
    ledger: { id: ledger.id, name: ledger.name, groupName: ledger.groupName, nature: ledger.nature },
    opening: toBalance(opening),
    closing: toBalance(closing),
    totals: {
      debit: new Decimal(movement?.debit ?? '0').toFixed(2),
      credit: new Decimal(movement?.credit ?? '0').toFixed(2),
    },
    pageOpening: toBalance(pageOpening),
    data: data.map(({ signedBalance, net: _net, ...row }) => ({ ...row, balance: toBalance(signedBalance) })),
    page: query.page,
    pageSize: query.pageSize,
    total: rowCount,
    totalPages: Math.max(1, Math.ceil(rowCount / query.pageSize)),
  };
}

export async function ledgerBalances(ctx: AccountingCtx, query: LedgerBalancesQuery): Promise<LedgerBalancesResponse> {
  if (!isValidIsoDate(query.asOf)) {
    throw new AppError('ACCOUNTING_RANGE_INVALID', undefined, { fieldIssues: { asOf: [{ code: 'DATE_INVALID' }] } });
  }
  const sort = parseBalanceSort(query.sort);
  const b = await loadBooks(ctx);
  const fy = financialYearOf(query.asOf, b.startMonth);
  const fyInfo = { start: fy.startDate, isFirst: fy.startDate <= b.firstFyStart };
  const [ledgers, groups, sums] = await Promise.all([
    mastersService.listReportLedgers(ctx.client, ctx.companyId),
    mastersService.listReportGroups(ctx.client, ctx.companyId),
    reports.sumByLedger(ctx.client, ctx.companyId, { to: query.asOf, since: fy.startDate }),
  ]);

  let allowedGroups: Set<string> | null = null;
  if (query.groupId) {
    allowedGroups = new Set([query.groupId]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const g of groups) {
        if (g.parentId && allowedGroups.has(g.parentId) && !allowedGroups.has(g.id)) {
          allowedGroups.add(g.id);
          grew = true;
        }
      }
    }
  }
  const needle = query.search?.toLocaleLowerCase();
  const rows = ledgers
    .filter((l) => (allowedGroups ? allowedGroups.has(l.groupId) : true))
    .filter((l) => (needle ? l.name.toLocaleLowerCase().includes(needle) : true))
    .map((l) => ({ ledger: l, balance: balanceOver(l, sums.get(l.id), fyInfo) }))
    .filter((r) => !query.nonZeroOnly || !r.balance.isZero());

  const cmp = (a: string, c: string): number => a.localeCompare(c, 'en', { sensitivity: 'base' });
  rows.sort((x, y) => {
    const byName = cmp(x.ledger.name, y.ledger.name);
    const primary = sort.field === 'group' ? cmp(x.ledger.groupName, y.ledger.groupName) || byName : byName;
    return (sort.dir === 'asc' ? primary : -primary) || x.ledger.id.localeCompare(y.ledger.id);
  });

  const start = (query.page - 1) * query.pageSize;
  return {
    data: rows.slice(start, start + query.pageSize).map((r) => ({
      ledgerId: r.ledger.id,
      name: r.ledger.name,
      groupId: r.ledger.groupId,
      groupName: r.ledger.groupName,
      nature: r.ledger.nature,
      balance: toBalance(r.balance),
    })),
    page: query.page,
    pageSize: query.pageSize,
    total: rows.length,
    totalPages: Math.max(1, Math.ceil(rows.length / query.pageSize)),
  };
}

function parseBalanceSort(sort: string | undefined): { field: 'name' | 'group'; dir: 'asc' | 'desc' } {
  if (!sort) return { field: 'name', dir: 'asc' };
  const [field, dir] = sort.split(':');
  if ((field !== 'name' && field !== 'group') || (dir !== 'asc' && dir !== 'desc')) {
    throw new AppError(
      'REQUEST_SORT_FIELD_INVALID',
      { field: sort, allowed: LEDGER_BALANCE_SORTS.join(', ') },
      { fieldIssues: { sort: [{ code: 'OPTION_INVALID' }] } },
    );
  }
  return { field, dir };
}

// ------------------------------------------------------ cost centres (M21)

/** Posted movement per ledger and month, for budgets. `costCentreId` null = the whole company. */
export async function monthlyLedgerMovement(ctx: AccountingCtx, q: { dateFrom: string; dateTo: string; costCentreId: string | null }) {
  assertRange(q.dateFrom, q.dateTo);
  return reports.movementByLedgerAndMonth(ctx.client, ctx.companyId, { from: q.dateFrom, to: q.dateTo, costCentreId: q.costCentreId });
}

/** Posted movement per cost centre and ledger. */
export async function costCentreMovement(ctx: AccountingCtx, q: { dateFrom: string; dateTo: string }) {
  assertRange(q.dateFrom, q.dateTo);
  return reports.movementByCostCentre(ctx.client, ctx.companyId, { from: q.dateFrom, to: q.dateTo });
}

// ------------------------------------------------------------ trial balance

const NATURE_ORDER: Record<string, number> = { asset: 0, liability: 1, income: 2, expense: 3 };

export interface Amounts {
  opening: Decimal;
  debit: Decimal;
  credit: Decimal;
  closing: Decimal;
}

function emptyAmounts(): Amounts {
  return { opening: ZERO, debit: ZERO, credit: ZERO, closing: ZERO };
}

function isZeroRow(a: Amounts): boolean {
  return a.opening.isZero() && a.debit.isZero() && a.credit.isZero() && a.closing.isZero();
}

/** T-2004: posted debit and credit per ledger in a range; a ledger without movement is absent. */
export async function ledgerMovements(ctx: AccountingCtx, range: { dateFrom: string; dateTo: string }): Promise<Map<string, { debit: string; credit: string }>> {
  return reports.movementByLedger(ctx.client, ctx.companyId, { from: range.dateFrom, to: range.dateTo });
}

/**
 * The per-ledger opening, movement and closing of a range inside one FY, exactly as the trial balance shows them
 * (same FY rules, same Masters openings, debit positive). Shared by the trial balance and the cash flow (T-1705 D4)
 * so the two can never disagree. The caller has already validated the range.
 */
export async function ledgerAmountsForRange(
  ctx: AccountingCtx,
  b: Books,
  range: { dateFrom: string; dateTo: string },
): Promise<{ ledgers: mastersService.ReportLedger[]; ledgerAmounts: Map<string, Amounts>; openingsTotal: Decimal; pnlOpenings: Decimal }> {
  const fy = financialYearOf(range.dateFrom, b.startMonth);
  const fyInfo = { start: fy.startDate, isFirst: fy.startDate <= b.firstFyStart };
  const [ledgers, before, moves] = await Promise.all([
    mastersService.listReportLedgers(ctx.client, ctx.companyId),
    sumsBefore(ctx, range.dateFrom, fy.startDate),
    reports.movementByLedger(ctx.client, ctx.companyId, { from: range.dateFrom, to: range.dateTo }),
  ]);
  const ledgerAmounts = new Map<string, Amounts>();
  let openingsTotal = ZERO;
  let pnlOpenings = ZERO;
  for (const l of ledgers) {
    const opening = balanceOver(l, before.get(l.id), fyInfo);
    const m = moves.get(l.id);
    const debit = new Decimal(m?.debit ?? '0');
    const credit = new Decimal(m?.credit ?? '0');
    ledgerAmounts.set(l.id, { opening, debit, credit, closing: opening.plus(debit).minus(credit) });
    const masterOpening = signedOpening(l.openingBalance, l.openingDrCr);
    openingsTotal = openingsTotal.plus(masterOpening);
    if (isPnl(l.nature)) pnlOpenings = pnlOpenings.plus(masterOpening);
  }
  return { ledgers, ledgerAmounts, openingsTotal, pnlOpenings };
}

/**
 * D6: the trial balance always balances. Two synthetic rows are reported but
 * never posted: the difference in Masters openings, and the previous years'
 * profit or loss for a range after the first FY. `balanced` is computed from
 * the totals, not asserted; a false is a bug and is logged.
 */
export async function trialBalance(ctx: AccountingCtx, query: TrialBalanceQuery): Promise<TrialBalanceResponse> {
  assertRange(query.dateFrom, query.dateTo);
  const b = await loadBooks(ctx);
  const fy = financialYearOf(query.dateFrom, b.startMonth);
  if (query.dateTo > fy.endDate) {
    throw new AppError('ACCOUNTING_RANGE_SPANS_FY', { fyLabel: fy.label }, { fieldIssues: { dateTo: [{ code: 'DATE_RANGE_INVALID' }] } });
  }
  const isFirstFy = fy.startDate <= b.firstFyStart;

  const [{ ledgers, ledgerAmounts, openingsTotal, pnlOpenings }, groups, systemGroups] = await Promise.all([
    ledgerAmountsForRange(ctx, b, query),
    mastersService.listReportGroups(ctx.client, ctx.companyId),
    mastersService.listSystemGroupIds(ctx.client, ctx.companyId),
  ]);
  const stockGroupId = systemGroups.stock_in_hand;

  // T-1704 D2/D6: computed stock. S0 = the virtual opening at the books start; C = this FY's opening stock (the
  // previous FY's closing stock, or S0 in the first FY); closing is for information only (the TB stays at opening stock).
  const stockCache = cachedStock(ctx);
  const [s0Fig, openFig, closeFig] = await Promise.all([stockCache.opening(b.booksStartDate), stockCache.opening(fy.startDate), stockCache.closing(query.dateTo)]);
  const s0 = new Decimal(s0Fig.value);
  const stockOpening = new Decimal(openFig.value);

  // (a) Difference in opening balances: the amount that would make Masters openings (and the opening stock S0) net to zero.
  const openingDifference = openingsTotal.plus(s0).negated();

  // (b) Profit & Loss A/c (previous years): every income and expense line before this FY, plus their Masters openings,
  // less the stock effect (C - S0) of those years (a stock gain is a credit).
  let priorPnl: Decimal | null = null;
  if (!isFirstFy) {
    priorPnl = (await priorYearsPnl(ctx, ledgers, fy.startDate, pnlOpenings)).minus(stockOpening.minus(s0));
    // T-2002 D6: what earlier closes transferred out of the P&L sits in the appropriation ledger. Fold it into this row, so
    // only this year's own transfer (if the year is closed) shows on the ledger's line.
    const id = await appropriationLedgerId(ctx);
    const a = id === null ? undefined : ledgerAmounts.get(id);
    if (id !== null && a) {
      priorPnl = priorPnl.plus(a.opening);
      ledgerAmounts.set(id, { ...a, opening: ZERO, closing: a.debit.minus(a.credit) });
    }
  }

  // The group tree, with ledger amounts rolled up.
  const childrenOf = new Map<string | null, typeof groups>();
  for (const g of groups) {
    const list = childrenOf.get(g.parentId) ?? [];
    list.push(g);
    childrenOf.set(g.parentId, list);
  }
  const ledgersOf = new Map<string, typeof ledgers>();
  for (const l of ledgers) {
    const list = ledgersOf.get(l.groupId) ?? [];
    list.push(l);
    ledgersOf.set(l.groupId, list);
  }
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const byName = (x: { name: string }, y: { name: string }): number => x.name.localeCompare(y.name, 'en', { sensitivity: 'base' });

  type Row = TrialBalanceResponse['rows'][number];
  const rows: Row[] = [];
  const rootSums: Amounts[] = [];

  const walk = (groupId: string, depth: number, isRoot: boolean): Amounts => {
    const group = groupById.get(groupId)!;
    const slot = rows.length;
    rows.push(undefined as unknown as Row); // reserve the group's place ahead of its children
    const total = emptyAmounts();
    const add = (a: Amounts): void => {
      total.opening = total.opening.plus(a.opening);
      total.debit = total.debit.plus(a.debit);
      total.credit = total.credit.plus(a.credit);
      total.closing = total.closing.plus(a.closing);
    };
    for (const child of [...(childrenOf.get(groupId) ?? [])].sort(byName)) add(walk(child.id, depth + 1, false));
    for (const l of [...(ledgersOf.get(groupId) ?? [])].sort(byName)) {
      const a = ledgerAmounts.get(l.id)!;
      add(a);
      if (query.view === 'ledger' && (query.showZero || !isZeroRow(a))) {
        rows.push({
          kind: 'ledger',
          id: l.id,
          parentId: groupId,
          name: l.name,
          depth: depth + 1,
          nature: l.nature,
          opening: toBalance(a.opening),
          debit: a.debit.toFixed(2),
          credit: a.credit.toFixed(2),
          closing: toBalance(a.closing),
        });
      }
    }
    if (groupId === stockGroupId && !stockOpening.isZero()) {
      // T-1704 D6: the computed opening-stock line. No movement: it is in the opening and, unchanged, in the closing.
      const a: Amounts = { opening: stockOpening, debit: ZERO, credit: ZERO, closing: stockOpening };
      add(a);
      rows.push({
        kind: 'stock',
        id: TRIAL_BALANCE_STOCK_ROW_ID,
        parentId: groupId,
        name: 'Opening stock',
        depth: depth + 1,
        nature: 'asset',
        opening: toBalance(a.opening),
        debit: '0.00',
        credit: '0.00',
        closing: toBalance(a.closing),
      });
    }
    rows[slot] = {
      kind: 'group',
      id: group.id,
      parentId: group.parentId,
      name: group.name,
      depth,
      nature: group.nature,
      opening: toBalance(total.opening),
      debit: total.debit.toFixed(2),
      credit: total.credit.toFixed(2),
      closing: toBalance(total.closing),
    };
    if (isRoot) rootSums.push(total);
    return total;
  };

  const roots = [...(childrenOf.get(null) ?? [])].sort(
    (x, y) => (NATURE_ORDER[x.nature] ?? 9) - (NATURE_ORDER[y.nature] ?? 9) || byName(x, y),
  );
  for (const root of roots) walk(root.id, 0, true);

  // Drop zero rows (a group is zero only when everything beneath it is).
  const shown = query.showZero
    ? rows
    : rows.filter((r) => {
        const zero = new Decimal(r.opening.amount).isZero() && new Decimal(r.debit).isZero() && new Decimal(r.credit).isZero() && new Decimal(r.closing.amount).isZero();
        return !zero;
      });

  // Totals from the top-level groups, plus the synthetic rows.
  let openingDr = ZERO, openingCr = ZERO, closingDr = ZERO, closingCr = ZERO, debit = ZERO, credit = ZERO;
  const side = (value: Decimal, dr: Decimal, cr: Decimal): [Decimal, Decimal] =>
    value.isNegative() ? [dr, cr.plus(value.abs())] : [dr.plus(value), cr];
  for (const s of rootSums) {
    [openingDr, openingCr] = side(s.opening, openingDr, openingCr);
    [closingDr, closingCr] = side(s.closing, closingDr, closingCr);
    debit = debit.plus(s.debit);
    credit = credit.plus(s.credit);
  }
  // Defensive: with no Stock-in-Hand group the stock line cannot sit in the tree, but the report must still balance.
  const orphanStock = stockGroupId === undefined ? stockOpening : null;
  for (const synthetic of [openingDifference, priorPnl, orphanStock]) {
    if (synthetic === null || synthetic.isZero()) continue;
    // A synthetic row has no movement: it is in the opening and, unchanged, in the closing.
    [openingDr, openingCr] = side(synthetic, openingDr, openingCr);
    [closingDr, closingCr] = side(synthetic, closingDr, closingCr);
  }
  const balanced = debit.equals(credit) && openingDr.equals(openingCr) && closingDr.equals(closingCr);
  if (!balanced) {
    console.error('Trial balance does not balance; this is a bug.', {
      companyId: ctx.companyId,
      range: [query.dateFrom, query.dateTo],
      openingDr: openingDr.toFixed(2), openingCr: openingCr.toFixed(2),
      debit: debit.toFixed(2), credit: credit.toFixed(2),
      closingDr: closingDr.toFixed(2), closingCr: closingCr.toFixed(2),
    });
  }

  // T-1704 D7/D8: stock warnings.
  const warnings = stockWarnings({
    costMissingCount: Math.max(openFig.costMissingCount, closeFig.costMissingCount),
    stockNonZero: !stockOpening.isZero() || !new Decimal(closeFig.value).isZero(),
    stockLedgerBalances: stockGroupId
      ? ledgers.filter((l) => groupInSubtree(groups, l.groupId, stockGroupId) && !(ledgerAmounts.get(l.id)?.closing ?? ZERO).isZero()).length
      : 0,
  });

  return {
    range: { dateFrom: query.dateFrom, dateTo: query.dateTo, fyLabel: fy.label },
    rows: shown,
    synthetic: {
      openingDifference: openingDifference.isZero() ? null : toBalance(openingDifference),
      profitLossPriorYears: priorPnl === null || priorPnl.isZero() ? null : toBalance(priorPnl),
    },
    totals: {
      openingDr: openingDr.toFixed(2),
      openingCr: openingCr.toFixed(2),
      debit: debit.toFixed(2),
      credit: credit.toFixed(2),
      closingDr: closingDr.toFixed(2),
      closingCr: closingCr.toFixed(2),
    },
    balanced,
    stock: { opening: stockOpening.toFixed(2), closing: closeFig.value, costMissingCount: Math.max(openFig.costMissingCount, closeFig.costMissingCount) },
    meta: { key: 'trial_balance', generatedAt: new Date().toISOString(), range: { from: query.dateFrom, to: query.dateTo }, currency: 'INR', warnings },
  };
}

// ------------------------------------------------- T-1704: stock helpers shared by the TB, P&L and balance sheet

/**
 * Income and expense ledgers' Masters openings plus every posted income/expense line before `fyStart`, debit
 * positive (a positive figure is a prior-years LOSS). The stock effect of those years is added by the caller.
 */
async function priorYearsPnl(ctx: AccountingCtx, ledgers: mastersService.ReportLedger[], fyStart: string, pnlOpenings: Decimal): Promise<Decimal> {
  const upToPrior = await reports.sumByLedger(ctx.client, ctx.companyId, { to: addDays(fyStart, -1), since: null });
  let sum = pnlOpenings;
  for (const l of ledgers) {
    if (isPnl(l.nature)) {
      const s = upToPrior.get(l.id);
      sum = sum.plus(net(s?.debitAll, s?.creditAll));
    }
  }
  return sum;
}

/** True when `groupId` is `rootId` or sits anywhere beneath it. */
export function groupInSubtree(groups: mastersService.ReportGroup[], groupId: string, rootId: string): boolean {
  const byId = new Map(groups.map((g) => [g.id, g]));
  let cursor: string | null = groupId;
  for (let hops = 0; cursor !== null && hops < 64; hops += 1) {
    if (cursor === rootId) return true;
    cursor = byId.get(cursor)?.parentId ?? null;
  }
  return false;
}

/** T-2002 D6: the ledger the year-end close moves profit through; null until the first close. */
export async function appropriationLedgerId(ctx: AccountingCtx): Promise<string | null> {
  return (await peekLedgerDefaults(ctx, ['pnl_appropriation'])).pnl_appropriation?.id ?? null;
}

/** D7 and D8: the stock warnings every statement carries. */
function stockWarnings(input: { costMissingCount: number; stockNonZero: boolean; stockLedgerBalances: number }): ReportWarning[] {
  const warnings: ReportWarning[] = [];
  if (input.costMissingCount > 0) warnings.push({ code: 'REPORTS_STOCK_COST_MISSING', params: { count: String(input.costMissingCount) } });
  if (input.stockLedgerBalances > 0 && input.stockNonZero) {
    warnings.push({ code: 'REPORTS_STOCK_LEDGER_BALANCE', params: { ledgerCount: String(input.stockLedgerBalances) } });
  }
  return warnings;
}

// ------------------------------------------------- T-1703: cash book, bank book, voucher register

/** Group system keys behind each money book (T-0801 D11: found by key, because a user may rename a system group). */
const MONEY_BOOK_ROOTS = { cash: ['cash_in_hand'], bank: ['bank_accounts', 'bank_od_cc'] } as const;

/** Every ledger (active or not: it still has history) in the group tree under the book's system groups. */
async function moneyLedgers(ctx: AccountingCtx, kind: 'cash' | 'bank') {
  const [keys, groups, ledgers] = await Promise.all([
    mastersService.listSystemGroupIds(ctx.client, ctx.companyId),
    mastersService.listReportGroups(ctx.client, ctx.companyId),
    mastersService.listReportLedgers(ctx.client, ctx.companyId),
  ]);
  const allowed = new Set(MONEY_BOOK_ROOTS[kind].flatMap((k) => (keys[k] ? [keys[k]] : [])));
  let grew = allowed.size > 0;
  while (grew) {
    grew = false;
    for (const g of groups) {
      if (g.parentId && allowed.has(g.parentId) && !allowed.has(g.id)) {
        allowed.add(g.id);
        grew = true;
      }
    }
  }
  return ledgers.filter((l) => allowed.has(l.groupId)).sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || a.id.localeCompare(b.id));
}

function reportMetaOf(key: 'cash_book' | 'bank_book' | 'journal_register', range: { from: string; to: string }) {
  return { key, generatedAt: new Date().toISOString(), range, currency: 'INR' as const, warnings: [] };
}

/**
 * D1-D3, D5: the running statement of the money ledgers. `ledgerId` absent (cash book only) combines every cash
 * ledger into one running balance; present, it must sit under the book's own system group.
 */
export async function cashBankBook(
  ctx: AccountingCtx,
  kind: 'cash' | 'bank',
  query: CashBookQuery | BankBookQuery,
): Promise<CashBankBookResponse> {
  assertRange(query.dateFrom, query.dateTo);
  const candidates = await moneyLedgers(ctx, kind);
  let selected = candidates;
  if (query.ledgerId) {
    selected = candidates.filter((l) => l.id === query.ledgerId);
    if (selected.length === 0) {
      throw new AppError('REPORTS_PARAMS_INVALID', undefined, { fieldIssues: { ledgerId: [{ code: 'OPTION_INVALID' }] } });
    }
  }
  const ledgerIds = selected.map((l) => l.id);
  const meta = reportMetaOf(kind === 'cash' ? 'cash_book' : 'bank_book', { from: query.dateFrom, to: query.dateTo });
  const empty = {
    ledgers: selected.map((l) => ({ id: l.id, name: l.name, groupName: l.groupName })),
    page: query.page,
    pageSize: query.pageSize,
    meta,
  };
  if (ledgerIds.length === 0) {
    const zero = toBalance(ZERO);
    return { ...empty, data: [], total: 0, totalPages: 1, opening: zero, closing: zero, pageOpening: zero, totals: { receipt: '0.00', payment: '0.00' } };
  }

  const sums = await reports.moneyBookSums(ctx.client, ctx.companyId, { ledgerIds, from: query.dateFrom, to: query.dateTo });
  const masters = selected.reduce((sum, l) => sum.plus(signedOpening(l.openingBalance, l.openingDrCr)), ZERO);
  const opening = masters.plus(net(sums.beforeDebit, sums.beforeCredit));
  const closing = opening.plus(net(sums.rangeDebit, sums.rangeCredit));

  const { rows, total } = await reports.listMoneyBookRows(ctx.client, ctx.companyId, {
    ledgerIds,
    from: query.dateFrom,
    to: query.dateTo,
    page: query.page,
    pageSize: query.pageSize,
  });
  const rowCount = total > 0 ? total : await reports.countMoneyBookRows(ctx.client, ctx.companyId, { ledgerIds, from: query.dateFrom, to: query.dateTo });
  const counterNames = await ledgerNames(ctx, rows.flatMap((r) => r.counterLedgerIds));
  const data = rows.map((r) => ({
    voucherId: r.voucherId,
    date: r.date,
    type: r.type as CashBankBookResponse['data'][number]['type'],
    number: r.number,
    counterLedgers: r.counterLedgerIds.map((id) => ({ id, name: counterNames.get(id).name })),
    counterLedgerCount: r.counterLedgerCount,
    narration: r.narration,
    receipt: new Decimal(r.debit).toFixed(2),
    payment: new Decimal(r.credit).toFixed(2),
    signedBalance: opening.plus(r.cumulative),
    net: new Decimal(r.debit).minus(r.credit),
    // The bank-instrument reference lives in the Banking module, which publishes no read by voucher id yet: null until it does.
    instrumentReference: null as string | null,
  }));
  const first = data[0];
  const pageOpening = first ? first.signedBalance.minus(first.net) : query.page === 1 ? opening : closing;
  return {
    ...empty,
    data: data.map(({ signedBalance, net: _net, ...row }) => ({ ...row, balance: toBalance(signedBalance) })),
    total: rowCount,
    totalPages: Math.max(1, Math.ceil(rowCount / query.pageSize)),
    opening: toBalance(opening),
    closing: toBalance(closing),
    pageOpening: toBalance(pageOpening),
    totals: { receipt: new Decimal(sums.rangeDebit).toFixed(2), payment: new Decimal(sums.rangeCredit).toFixed(2) },
  };
}

/** T-2731: money in and out of the company's cash and bank accounts per month (`YYYY-MM`); a month without any is absent. */
export async function moneyInOutByMonth(ctx: AccountingCtx, q: { dateFrom: string; dateTo: string }): Promise<Map<string, { moneyIn: string; moneyOut: string }>> {
  assertRange(q.dateFrom, q.dateTo);
  const ledgerIds = [...(await moneyLedgers(ctx, 'cash')), ...(await moneyLedgers(ctx, 'bank'))].map((l) => l.id);
  if (ledgerIds.length === 0) return new Map();
  const rows = await reports.moneyInOutByMonth(ctx.client, ctx.companyId, { ledgerIds, from: q.dateFrom, to: q.dateTo });
  return new Map(rows.map((r) => [r.month, { moneyIn: r.moneyIn, moneyOut: r.moneyOut }]));
}

/**
 * D4: posted vouchers of one type with their lines and totals. Voided vouchers are listed flagged, never in the
 * totals (the totals come from `posted_voucher_lines`, which holds posted vouchers only).
 */
export async function voucherRegister(ctx: AccountingCtx, query: VoucherRegisterQuery): Promise<VoucherRegisterResponse> {
  assertRange(query.dateFrom, query.dateTo);
  if (daysBetween(query.dateFrom, query.dateTo) + 1 > VOUCHER_REGISTER_MAX_DAYS) {
    throw new AppError('REPORTS_RANGE_TOO_LONG', { maxDays: VOUCHER_REGISTER_MAX_DAYS }, { fieldIssues: { dateTo: [{ code: 'TOO_LARGE' }] } });
  }
  const { rows, total } = await reports.listVoucherRows(
    ctx.client,
    ctx.companyId,
    { statuses: query.includeVoided ? ['posted', 'voided'] : ['posted'], type: query.type, dateFrom: query.dateFrom, dateTo: query.dateTo },
    'v.voucher_date, v.number NULLS LAST, v.created_at, v.id',
    query.page,
    query.pageSize,
  );
  const lines = await reports.listCurrentLinesFor(ctx.client, ctx.companyId, rows.map((r) => r.id));
  const names = await ledgerNames(ctx, lines.map((l) => l.ledgerId));
  const byVoucher = new Map<string, VoucherRegisterResponse['data'][number]['lines']>();
  for (const l of lines) {
    const list = byVoucher.get(l.voucherId) ?? [];
    list.push({ ledgerId: l.ledgerId, ledgerName: names.get(l.ledgerId).name, debit: l.debit, credit: l.credit });
    byVoucher.set(l.voucherId, list);
  }
  const totals = await reports.postedTotals(ctx.client, ctx.companyId, { dateFrom: query.dateFrom, dateTo: query.dateTo, type: query.type });
  const count = await reports.countPostedVouchers(ctx.client, ctx.companyId, { dateFrom: query.dateFrom, dateTo: query.dateTo, type: query.type });
  return {
    data: rows.map((r) => ({
      voucherId: r.id,
      date: r.date,
      type: r.type as VoucherRegisterResponse['data'][number]['type'],
      number: r.number,
      narration: r.narration,
      status: r.status === 'voided' ? ('voided' as const) : ('posted' as const),
      sourceModule: r.sourceModule,
      lines: (byVoucher.get(r.id) ?? []).map((l) => ({ ...l, debit: new Decimal(l.debit).toFixed(2), credit: new Decimal(l.credit).toFixed(2) })),
      total: new Decimal(r.amount).toFixed(2),
    })),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    totals: { debit: new Decimal(totals.debit).toFixed(2), credit: new Decimal(totals.credit).toFixed(2), count },
    meta: reportMetaOf('journal_register', { from: query.dateFrom, to: query.dateTo }),
  };
}

// ------------------------------------------------- T-1704: profit & loss and balance sheet (periodic stock)

type Cols = Decimal[];
const zerosOf = (n: number): Cols => Array.from({ length: n }, () => ZERO);
const addCols = (a: Cols, b: Cols): Cols => a.map((v, i) => v.plus(b[i] ?? ZERO));
const subCols = (a: Cols, b: Cols): Cols => a.map((v, i) => v.minus(b[i] ?? ZERO));
const negCols = (a: Cols): Cols => a.map((v) => v.negated());
const colsZero = (a: Cols): boolean => a.every((v) => v.isZero());
const fmtCols = (a: Cols): string[] => a.map((v) => v.toFixed(2));
const maxZero = (a: Cols): Cols => a.map((v) => (v.isPositive() && !v.isZero() ? v : ZERO));
const sumCols = (list: Cols[], n: number): Cols => list.reduce((acc, c) => addCols(acc, c), zerosOf(n));

function assertDateField(field: string, value: string): void {
  if (!isValidIsoDate(value)) {
    throw new AppError('ACCOUNTING_RANGE_INVALID', undefined, { fieldIssues: { [field]: [{ code: 'DATE_INVALID' }] } });
  }
}

interface StatementTree {
  childrenOf: Map<string | null, mastersService.ReportGroup[]>;
  ledgersOf: Map<string, mastersService.ReportLedger[]>;
}

function treeOf(groups: mastersService.ReportGroup[], ledgers: mastersService.ReportLedger[]): StatementTree {
  const childrenOf = new Map<string | null, mastersService.ReportGroup[]>();
  for (const g of groups) {
    const list = childrenOf.get(g.parentId) ?? [];
    list.push(g);
    childrenOf.set(g.parentId, list);
  }
  const ledgersOf = new Map<string, mastersService.ReportLedger[]>();
  for (const l of ledgers) {
    const list = ledgersOf.get(l.groupId) ?? [];
    list.push(l);
    ledgersOf.set(l.groupId, list);
  }
  return { childrenOf, ledgersOf };
}

const byNameOf = (x: { name: string }, y: { name: string }): number => x.name.localeCompare(y.name, 'en', { sensitivity: 'base' });

interface ComputedRow {
  id: string;
  name: string;
  labelKey: string;
  amounts: Cols;
}

/**
 * One section of a statement: the given primary groups as a tree (group rows, sub-groups, ledgers), amounts per
 * column from `amountOf` (already on the section's natural side). `inject` puts a computed line (the closing
 * stock) under a group. Zero rows are dropped unless `showZero`; a group stays while anything beneath it shows.
 */
function buildSection(
  roots: mastersService.ReportGroup[],
  tree: StatementTree,
  columns: number,
  amountOf: (l: mastersService.ReportLedger) => Cols,
  showZero: boolean,
  inject?: { groupId: string | undefined; row: ComputedRow },
): { rows: FinancialStatementRow[]; total: Cols } {
  const walk = (g: mastersService.ReportGroup, depth: number): { rows: FinancialStatementRow[]; total: Cols } => {
    let total = zerosOf(columns);
    const childRows: FinancialStatementRow[] = [];
    for (const child of [...(tree.childrenOf.get(g.id) ?? [])].sort(byNameOf)) {
      const r = walk(child, depth + 1);
      total = addCols(total, r.total);
      childRows.push(...r.rows);
    }
    for (const l of [...(tree.ledgersOf.get(g.id) ?? [])].sort(byNameOf)) {
      const amounts = amountOf(l);
      total = addCols(total, amounts);
      if (showZero || !colsZero(amounts)) {
        childRows.push({ kind: 'ledger', id: l.id, parentId: g.id, name: l.name, depth: depth + 1, nature: l.nature, ledgerId: l.id, amounts: fmtCols(amounts) });
      }
    }
    if (inject && inject.groupId === g.id && !colsZero(inject.row.amounts)) {
      total = addCols(total, inject.row.amounts);
      childRows.push({
        kind: 'stock',
        id: inject.row.id,
        parentId: g.id,
        name: inject.row.name,
        labelKey: inject.row.labelKey,
        depth: depth + 1,
        nature: 'asset',
        amounts: fmtCols(inject.row.amounts),
      });
    }
    const visible = showZero || !colsZero(total) || childRows.length > 0;
    if (!visible) return { rows: [], total };
    const row: FinancialStatementRow = { kind: 'group', id: g.id, parentId: g.parentId, name: g.name, depth, nature: g.nature, amounts: fmtCols(total) };
    return { rows: [row, ...childRows], total };
  };
  const rows: FinancialStatementRow[] = [];
  let total = zerosOf(columns);
  for (const root of roots) {
    const r = walk(root, 0);
    rows.push(...r.rows);
    total = addCols(total, r.total);
  }
  return { rows, total };
}

function syntheticRow(id: string, name: string, labelKey: string, nature: FinancialStatementRow['nature'], depth: number, amounts: Cols, parentId: string | null = null): FinancialStatementRow {
  return { kind: 'synthetic', id, parentId, name, labelKey, depth, nature, amounts: fmtCols(amounts) };
}

function computedStockRow(id: string, name: string, labelKey: string, depth: number, amounts: Cols): FinancialStatementRow {
  return { kind: 'stock', id, parentId: null, name, labelKey, depth, nature: 'asset', amounts: fmtCols(amounts) };
}

/** Calendar-month columns inside [from, to]; the first and last may be partial. */
function monthColumns(from: string, to: string): FinancialStatementColumn[] {
  const out: FinancialStatementColumn[] = [];
  let start = from;
  while (start <= to) {
    const y = Number(start.slice(0, 4));
    const m = Number(start.slice(5, 7));
    const nextMonthStart = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
    const end = addDays(nextMonthStart, -1);
    const stop = end < to ? end : to;
    out.push({ key: start.slice(0, 7), dateFrom: start, dateTo: stop });
    start = addDays(stop, 1);
  }
  return out;
}

/** D3: where each primary group goes. System groups by key (a user may rename them); user groups by nature. */
const TRADING_DEBIT_KEYS = ['purchase_accounts', 'direct_expenses'];
const TRADING_CREDIT_KEYS = ['sales_accounts', 'direct_income'];

function sectionRoots(
  groups: mastersService.ReportGroup[],
  systemGroups: Record<string, string>,
): { td: mastersService.ReportGroup[]; tc: mastersService.ReportGroup[]; pd: mastersService.ReportGroup[]; pc: mastersService.ReportGroup[] } {
  const keyOf = new Map(Object.entries(systemGroups).map(([key, id]) => [id, key]));
  const order = (keys: string[]) => (a: mastersService.ReportGroup, b: mastersService.ReportGroup): number => {
    const ia = keys.indexOf(keyOf.get(a.id) ?? '');
    const ib = keys.indexOf(keyOf.get(b.id) ?? '');
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || byNameOf(a, b);
  };
  const roots = groups.filter((g) => g.parentId === null);
  const td: mastersService.ReportGroup[] = [];
  const tc: mastersService.ReportGroup[] = [];
  const pd: mastersService.ReportGroup[] = [];
  const pc: mastersService.ReportGroup[] = [];
  for (const g of roots) {
    const key = keyOf.get(g.id) ?? '';
    if (TRADING_DEBIT_KEYS.includes(key)) td.push(g);
    else if (TRADING_CREDIT_KEYS.includes(key)) tc.push(g);
    else if (g.nature === 'expense') pd.push(g);
    else if (g.nature === 'income') pc.push(g);
  }
  td.sort(order(TRADING_DEBIT_KEYS));
  tc.sort(order(TRADING_CREDIT_KEYS));
  pd.sort(order(['indirect_expenses']));
  pc.sort(order(['indirect_income']));
  return { td, tc, pd, pc };
}

/** Profit & Loss for a period inside one financial year (D3, D4). */
export async function profitAndLoss(ctx: AccountingCtx, query: ProfitAndLossQuery): Promise<ProfitAndLossResponse> {
  assertRange(query.dateFrom, query.dateTo);
  const b = await loadBooks(ctx);
  const fy = financialYearOf(query.dateFrom, b.startMonth);
  if (query.dateTo > fy.endDate) {
    throw new AppError('ACCOUNTING_RANGE_SPANS_FY', { fyLabel: fy.label }, { fieldIssues: { dateTo: [{ code: 'DATE_RANGE_INVALID' }] } });
  }
  const isFirstFy = fy.startDate <= b.firstFyStart;
  const total: FinancialStatementColumn = { key: 'total', dateFrom: query.dateFrom, dateTo: query.dateTo };
  const columns: FinancialStatementColumn[] = query.columns === 'monthly' ? [...monthColumns(query.dateFrom, query.dateTo), total] : [total];
  if (columns.length - (query.columns === 'monthly' ? 1 : 0) > PNL_MAX_MONTH_COLUMNS) {
    throw new AppError('ACCOUNTING_RANGE_INVALID', undefined, { fieldIssues: { dateTo: [{ code: 'DATE_RANGE_INVALID' }] } });
  }
  const n = columns.length;

  const [ledgers, groups, systemGroups] = await Promise.all([
    mastersService.listReportLedgers(ctx.client, ctx.companyId),
    mastersService.listReportGroups(ctx.client, ctx.companyId),
    mastersService.listSystemGroupIds(ctx.client, ctx.companyId),
  ]);
  const tree = treeOf(groups, ledgers);

  // Per ledger, per column: net debit-positive movement. In the first FY the Masters opening of an income or
  // expense ledger belongs to the period that starts on the FY start (as the trial balance's opening does).
  const netOf = new Map<string, Cols>();
  const movements = await Promise.all(columns.map((c) => reports.movementByLedger(ctx.client, ctx.companyId, { from: c.dateFrom, to: c.dateTo })));
  for (const l of ledgers) {
    if (!isPnl(l.nature)) continue;
    const opening = signedOpening(l.openingBalance, l.openingDrCr);
    netOf.set(
      l.id,
      columns.map((c, i) => {
        const m = movements[i]?.get(l.id);
        const base = new Decimal(m?.debit ?? '0').minus(m?.credit ?? '0');
        return isFirstFy && c.dateFrom === fy.startDate ? base.plus(opening) : base;
      }),
    );
  }
  const debitSide = (l: mastersService.ReportLedger): Cols => netOf.get(l.id) ?? zerosOf(n);
  const creditSide = (l: mastersService.ReportLedger): Cols => negCols(debitSide(l));

  // Computed stock per column (D2): opening at the column's start, closing at its end.
  const stock = cachedStock(ctx);
  const openingFigs = await Promise.all(columns.map((c) => stock.opening(c.dateFrom)));
  const closingFigs = await Promise.all(columns.map((c) => stock.closing(c.dateTo)));
  const openingStockCols = openingFigs.map((f) => new Decimal(f.value));
  const closingStockCols = closingFigs.map((f) => new Decimal(f.value));
  const hasStock = !colsZero(openingStockCols) || !colsZero(closingStockCols);
  const costMissingCount = Math.max(0, ...openingFigs.map((f) => f.costMissingCount), ...closingFigs.map((f) => f.costMissingCount));

  const roots = sectionRoots(groups, systemGroups);
  const show = query.showZero;
  const td = buildSection(roots.td, tree, n, debitSide, show);
  const tc = buildSection(roots.tc, tree, n, creditSide, show);
  const pd = buildSection(roots.pd, tree, n, debitSide, show);
  const pc = buildSection(roots.pc, tree, n, creditSide, show);

  // Trading account.
  const tradingDebit: FinancialStatementRow[] = [
    ...(hasStock ? [computedStockRow('stock-opening', 'Opening stock', 'row.openingStock', 0, openingStockCols)] : []),
    ...td.rows,
  ];
  const tradingCredit: FinancialStatementRow[] = [...tc.rows, ...(hasStock ? [computedStockRow('stock-closing', 'Closing stock', 'row.closingStock', 0, closingStockCols)] : [])];
  const tradingDebitTotal = addCols(td.total, openingStockCols);
  const tradingCreditTotal = addCols(tc.total, closingStockCols);
  const gross = subCols(tradingCreditTotal, tradingDebitTotal);

  // Profit & Loss section: the gross result carries over to the side it falls on, per column.
  const grossProfitCols = maxZero(gross);
  const grossLossCols = maxZero(negCols(gross));
  const pnlDebit: FinancialStatementRow[] = [
    ...(colsZero(grossLossCols) ? [] : [syntheticRow('gross-loss', 'Gross loss b/f', 'row.grossLoss', 'expense', 0, grossLossCols)]),
    ...pd.rows,
  ];
  const pnlCredit: FinancialStatementRow[] = [
    ...(colsZero(grossProfitCols) ? [] : [syntheticRow('gross-profit', 'Gross profit b/f', 'row.grossProfit', 'income', 0, grossProfitCols)]),
    ...pc.rows,
  ];
  const pnlDebitTotal = addCols(pd.total, grossLossCols);
  const pnlCreditTotal = addCols(pc.total, grossProfitCols);
  const netProfit = subCols(pnlCreditTotal, pnlDebitTotal);

  return {
    meta: {
      key: 'profit_and_loss',
      generatedAt: new Date().toISOString(),
      range: { from: query.dateFrom, to: query.dateTo },
      currency: 'INR',
      warnings: stockWarnings({ costMissingCount, stockNonZero: hasStock, stockLedgerBalances: 0 }),
    },
    range: { dateFrom: query.dateFrom, dateTo: query.dateTo, fyLabel: fy.label },
    columns,
    trading: { debit: tradingDebit, credit: tradingCredit, debitTotal: fmtCols(tradingDebitTotal), creditTotal: fmtCols(tradingCreditTotal) },
    grossProfit: fmtCols(gross),
    pnl: { debit: pnlDebit, credit: pnlCredit, debitTotal: fmtCols(pnlDebitTotal), creditTotal: fmtCols(pnlCreditTotal) },
    netProfit: fmtCols(netProfit),
    stock: { opening: fmtCols(openingStockCols), closing: fmtCols(closingStockCols), costMissingCount },
  };
}

interface BalanceSheetColumn {
  /** Debit-positive balance per ledger (income and expense ledgers: this FY only). */
  balances: Map<string, Decimal>;
  closing: Decimal;
  closingMissing: number;
  openingMissing: number;
  previousYears: Decimal;
  currentPeriod: Decimal;
  /** Debit-positive. */
  difference: Decimal;
  fyStart: string;
  stockLedgerBalances: number;
}

/** D5: everything one balance-sheet column needs, for one as-on date. */
async function balanceSheetColumn(
  ctx: AccountingCtx,
  b: Books,
  ledgers: mastersService.ReportLedger[],
  groups: mastersService.ReportGroup[],
  stockGroupId: string | undefined,
  asOf: string,
  stock: ReturnType<typeof cachedStock>,
): Promise<BalanceSheetColumn> {
  const fy = financialYearOf(asOf, b.startMonth);
  const isFirst = fy.startDate <= b.firstFyStart;
  const sums = await reports.sumByLedger(ctx.client, ctx.companyId, { to: asOf, since: fy.startDate });
  const [s0Fig, openFig, closeFig] = await Promise.all([stock.opening(b.booksStartDate), stock.opening(fy.startDate), stock.closing(asOf)]);
  const s0 = new Decimal(s0Fig.value);
  const stockOpening = new Decimal(openFig.value);
  const closing = new Decimal(closeFig.value);

  const balances = new Map<string, Decimal>();
  let openingsTotal = ZERO;
  let pnlOpenings = ZERO;
  let pnlBalance = ZERO;
  for (const l of ledgers) {
    const balance = balanceOver(l, sums.get(l.id), { start: fy.startDate, isFirst });
    balances.set(l.id, balance);
    const masterOpening = signedOpening(l.openingBalance, l.openingDrCr);
    openingsTotal = openingsTotal.plus(masterOpening);
    if (isPnl(l.nature)) {
      pnlOpenings = pnlOpenings.plus(masterOpening);
      pnlBalance = pnlBalance.plus(balance);
    }
  }
  // Current period: FY start to the as-on date, with the stock effect: net profit = -(income/expense net) + closing - opening stock.
  const currentPeriod = pnlBalance.negated().plus(closing).minus(stockOpening);
  // Previous years: the T-0802 D6 figure (profit positive) plus the stock effect (C - S0) of those years.
  const previousYears = isFirst ? ZERO : (await priorYearsPnl(ctx, ledgers, fy.startDate, pnlOpenings)).negated().plus(stockOpening.minus(s0));
  const stockLedgerBalances = stockGroupId
    ? ledgers.filter((l) => groupInSubtree(groups, l.groupId, stockGroupId) && !(balances.get(l.id) ?? ZERO).isZero()).length
    : 0;
  return {
    balances,
    closing,
    closingMissing: closeFig.costMissingCount,
    openingMissing: openFig.costMissingCount,
    previousYears,
    currentPeriod,
    difference: openingsTotal.plus(s0).negated(),
    fyStart: fy.startDate,
    stockLedgerBalances,
  };
}

const LIABILITY_ROOT_ORDER = ['capital_account', 'loans_liability', 'current_liabilities'];
const ASSET_ROOT_ORDER = ['fixed_assets', 'investments', 'current_assets', 'suspense'];

/** The balance sheet at a date, optionally beside a comparison date (D5). */
export async function balanceSheet(ctx: AccountingCtx, query: BalanceSheetQuery): Promise<BalanceSheetResponse> {
  assertDateField('asOf', query.asOf);
  if (query.compareAsOf !== undefined) assertDateField('compareAsOf', query.compareAsOf);
  const b = await loadBooks(ctx);
  const dates = query.compareAsOf === undefined ? [query.asOf] : [query.asOf, query.compareAsOf];
  const n = dates.length;

  const [ledgers, groups, systemGroups] = await Promise.all([
    mastersService.listReportLedgers(ctx.client, ctx.companyId),
    mastersService.listReportGroups(ctx.client, ctx.companyId),
    mastersService.listSystemGroupIds(ctx.client, ctx.companyId),
  ]);
  const stockGroupId = systemGroups.stock_in_hand;
  const stock = cachedStock(ctx);
  const cols: BalanceSheetColumn[] = [];
  for (const date of dates) cols.push(await balanceSheetColumn(ctx, b, ledgers, groups, stockGroupId, date, stock));

  // T-2002 D6: the appropriation ledger is not listed under Reserves & Surplus; its balance is a line of the P&L A/c block.
  const appropriationId = await appropriationLedgerId(ctx);
  const tree = treeOf(groups, ledgers.filter((l) => l.id !== appropriationId));
  const keyOf = new Map(Object.entries(systemGroups).map(([key, id]) => [id, key]));
  const rootsOf = (nature: 'asset' | 'liability', order: string[]): mastersService.ReportGroup[] =>
    groups
      .filter((g) => g.parentId === null && g.nature === nature)
      .sort((x, y) => {
        const ix = order.indexOf(keyOf.get(x.id) ?? '');
        const iy = order.indexOf(keyOf.get(y.id) ?? '');
        return (ix < 0 ? 99 : ix) - (iy < 0 ? 99 : iy) || byNameOf(x, y);
      });
  const balanceCols = (l: mastersService.ReportLedger): Cols => cols.map((c) => c.balances.get(l.id) ?? ZERO);

  const closingCols = cols.map((c) => c.closing);
  const liabilities = buildSection(rootsOf('liability', LIABILITY_ROOT_ORDER), tree, n, (l) => negCols(balanceCols(l)), query.showZero);
  const assets = buildSection(
    rootsOf('asset', ASSET_ROOT_ORDER),
    tree,
    n,
    balanceCols,
    query.showZero,
    { groupId: stockGroupId, row: { id: 'stock-closing', name: 'Closing stock', labelKey: 'row.closingStock', amounts: closingCols } },
  );
  const stockOrphan = stockGroupId === undefined && !colsZero(closingCols);

  const previousYears = cols.map((c) => c.previousYears);
  const currentPeriod = cols.map((c) => c.currentPeriod);
  const transferred = cols.map((c) => (appropriationId === null ? ZERO : (c.balances.get(appropriationId) ?? ZERO)).negated());
  const profitTotal = sumCols([previousYears, currentPeriod, transferred], n);
  const difference = cols.map((c) => c.difference);

  const liabilityRows: FinancialStatementRow[] = [...liabilities.rows];
  if (query.showZero || !colsZero(profitTotal) || !colsZero(previousYears) || !colsZero(transferred)) {
    liabilityRows.push(syntheticRow('pnl-account', 'Profit & Loss A/c', 'row.profitLossAccount', 'liability', 0, profitTotal));
    if (query.showZero || !colsZero(previousYears)) {
      liabilityRows.push(syntheticRow('pnl-previous', 'Previous years', 'row.profitLossPriorYears', 'liability', 1, previousYears, 'pnl-account'));
    }
    liabilityRows.push(syntheticRow('pnl-current', 'Current period', 'row.profitLossCurrentPeriod', 'liability', 1, currentPeriod, 'pnl-account'));
    if (!colsZero(transferred)) {
      liabilityRows.push(syntheticRow('pnl-transferred', 'Transferred to capital / reserves', 'row.profitLossTransferred', 'liability', 1, transferred, 'pnl-account'));
    }
  }
  // The opening-balance difference sits on the side its sign falls, per column.
  const differenceDebit = maxZero(difference);
  const differenceCredit = maxZero(negCols(difference));
  const assetRows: FinancialStatementRow[] = [...assets.rows];
  if (stockOrphan) assetRows.push(computedStockRow('stock-closing', 'Closing stock', 'row.closingStock', 0, closingCols));
  if (!colsZero(differenceDebit)) assetRows.push(syntheticRow('opening-difference', 'Difference in opening balances', 'row.openingDifference', 'asset', 0, differenceDebit));
  if (!colsZero(differenceCredit)) {
    liabilityRows.push(syntheticRow('opening-difference', 'Difference in opening balances', 'row.openingDifference', 'liability', 0, differenceCredit));
  }

  const liabilityTotal = sumCols([liabilities.total, profitTotal, differenceCredit], n);
  const assetTotal = sumCols([assets.total, stockOrphan ? closingCols : zerosOf(n), differenceDebit], n);
  const balanced = liabilityTotal.every((v, i) => v.equals(assetTotal[i] ?? ZERO));
  if (!balanced) {
    console.error('Balance sheet does not balance; this is a bug.', {
      companyId: ctx.companyId,
      asOf: dates,
      liabilities: fmtCols(liabilityTotal),
      assets: fmtCols(assetTotal),
    });
  }

  const costMissingCount = Math.max(0, ...cols.map((c) => Math.max(c.closingMissing, c.openingMissing)));
  const primary = cols[0]!;
  return {
    meta: {
      key: 'balance_sheet',
      generatedAt: new Date().toISOString(),
      asOf: query.asOf,
      currency: 'INR',
      warnings: stockWarnings({
        costMissingCount,
        stockNonZero: !colsZero(closingCols) || !new Decimal((await stock.opening(primary.fyStart)).value).isZero(),
        stockLedgerBalances: primary.stockLedgerBalances,
      }),
    },
    columns: dates.map((d, i) => ({ key: i === 0 ? 'asOf' : 'compare', dateFrom: cols[i]!.fyStart, dateTo: d })),
    liabilities: liabilityRows,
    assets: assetRows,
    profitAndLoss: { previousYears: fmtCols(previousYears), currentPeriod: fmtCols(currentPeriod) },
    openingDifference: colsZero(difference) ? null : { side: difference[0]!.isNegative() ? 'cr' : 'dr', amounts: fmtCols(difference) },
    totals: { liabilities: fmtCols(liabilityTotal), assets: fmtCols(assetTotal) },
    stock: { closing: fmtCols(closingCols), costMissingCount },
    balanced,
  };
}

/** Everything in the cash and bank ledgers (an overdraft counts against it) at the end of `asOf`. */
export async function moneyBalanceAsOf(ctx: AccountingCtx, asOf: string): Promise<string> {
  const ids = (await Promise.all([moneyLedgers(ctx, 'cash'), moneyLedgers(ctx, 'bank')])).flat().map((l) => l.id);
  const balances = await ledgerBalancesAsOf(ctx, [...new Set(ids)], asOf);
  return [...balances.values()].reduce((sum, v) => sum.plus(v), ZERO).toFixed(2);
}

/**
 * T-1710 D2: the signed balance (debit positive, as a 2-place decimal string) of each ledger as at `asOf`, with the
 * same financial-year and Masters-opening rules as the ledger statement. Ledgers that do not exist are absent.
 */
export async function ledgerBalancesAsOf(ctx: AccountingCtx, ledgerIds: string[], asOf: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (ledgerIds.length === 0) return out;
  if (!isValidIsoDate(asOf)) {
    throw new AppError('ACCOUNTING_RANGE_INVALID', undefined, { fieldIssues: { asOf: [{ code: 'DATE_INVALID' }] } });
  }
  const b = await loadBooks(ctx);
  const fy = financialYearOf(asOf, b.startMonth);
  const fyInfo = { start: fy.startDate, isFirst: fy.startDate <= b.firstFyStart };
  const [ledgers, sums] = await Promise.all([
    mastersService.listReportLedgers(ctx.client, ctx.companyId, ledgerIds),
    reports.sumByLedger(ctx.client, ctx.companyId, { to: asOf, since: fy.startDate }),
  ]);
  for (const l of ledgers) out.set(l.id, balanceOver(l, sums.get(l.id), fyInfo).toFixed(2));
  return out;
}
