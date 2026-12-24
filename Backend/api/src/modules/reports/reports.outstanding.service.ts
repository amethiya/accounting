import {
  AGEING_BUCKETS,
  BILL_OUTSTANDING_SORTS,
  DUE_DATES_MAX_DAYS,
  PARTY_OUTSTANDING_SORTS,
  bucketOf,
  computeTargetBalance,
  settlementStatusOf,
  type AllocationTargetType,
  type BillBucket,
  type DueDatesQuery,
  type DueDatesResponse,
  type OutstandingBasis,
  type OutstandingBillResponse,
  type OutstandingBillRow,
  type OutstandingPartyResponse,
  type OutstandingPartyRow,
  type OutstandingQuery,
  type OutstandingResponse,
  type OutstandingSide,
  type ReportKey,
  type ReportMeta,
  type ReportWarning,
  type SettlementBase,
  type SettlementStatus,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as followUpsRepository from './reports.followups.repository.js';
import * as remindersRepository from './reports.reminders.repository.js';
import * as repository from './reports.repository.js';
import type { ReportCtx } from './reports.types.js';
import { AppError } from '../../common/errors.js';
import * as accountingReports from '../accounting/accounting.reports.service.js';
import * as bankingSettlement from '../banking/banking.settlement.service.js';
import * as expensesReports from '../expenses/expenses.reports.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as purchaseReports from '../purchase/purchase.reports.service.js';
import * as salesReports from '../sales/sales.reports.service.js';

/**
 * T-1710 - payment tracking: outstanding receivables and payables (party-wise and bill-wise), ageing as at any
 * date, and due-date lists. Everything is computed on read (D10): each owning module supplies its documents as at
 * the date, banking supplies the as-at allocation sums, accounting the ledger balances, and the balance is the one
 * T-1601 D5 formula (`computeTargetBalance`). This module owns no tables. Money is decimal.js; strings at the edges.
 */

const ZERO = new Decimal(0);
const BUCKET_KEYS = AGEING_BUCKETS.map((b) => b.key);

export interface OpenItem {
  targetType: AllocationTargetType;
  targetId: string;
  number: string | null;
  date: string;
  dueDate: string | null;
  partyId: string;
  partyName: string;
  partyAmount: string;
  adjustments: string;
  settled: string;
  refunded: string;
  /** Signed: below zero is a credit (refund due). Never zero in a returned item. */
  balance: string;
  status: SettlementStatus;
}

// ---------------------------------------------------------------- dates

function isValidIsoDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** Whole days from `from` to `to` (positive when `to` is later). */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

async function resolveAsOf(ctx: ReportCtx, asOf: string | undefined): Promise<{ asOf: string; today: string }> {
  const today = await repository.today(ctx.client);
  const value = asOf ?? today;
  if (!isValidIsoDate(value)) {
    throw new AppError('REPORTS_PARAMS_INVALID', undefined, { fieldIssues: { asOf: [{ code: 'DATE_INVALID' }] } });
  }
  if (value > today) {
    throw new AppError('REPORTS_PARAMS_INVALID', undefined, { fieldIssues: { asOf: [{ code: 'DATE_RANGE_INVALID' }] } });
  }
  return { asOf: value, today };
}

// ---------------------------------------------------------------- open items (D1, D2)

const TARGET_TYPES: Record<OutstandingSide, readonly AllocationTargetType[]> = {
  receivable: ['sales_invoice'],
  payable: ['purchase_bill', 'expense'],
};

async function fetchBases(ctx: ReportCtx, targetType: AllocationTargetType, asOf: string, partyIds: string[] | undefined): Promise<SettlementBase[]> {
  const scope = { client: ctx.client, companyId: ctx.companyId };
  switch (targetType) {
    case 'sales_invoice':
      return salesReports.listInvoicesForAgeing(scope, { asOf, partyIds });
    case 'purchase_bill':
      return purchaseReports.listBillsForAgeing(scope, { asOf, partyIds });
    case 'expense':
      return expensesReports.listPayablesForAgeing(scope, { asOf, partyIds });
  }
}

/**
 * D1: the open items of a side as at `asOf` (T-1601 D5 with every input cut at the date). Returns only items whose
 * balance is not zero: a credit stays, negative. Also the entry point T-1711 (party statement) and T-1712
 * (reminders) read.
 */
export async function openItemsAsOf(
  ctx: ReportCtx,
  args: { side: OutstandingSide; asOf: string; partyIds?: string[] | undefined },
): Promise<OpenItem[]> {
  const scope = { client: ctx.client, companyId: ctx.companyId };
  const out: OpenItem[] = [];
  for (const targetType of TARGET_TYPES[args.side]) {
    const bases = await fetchBases(ctx, targetType, args.asOf, args.partyIds);
    if (bases.length === 0) continue;
    // Without a party filter the sums cover every target of the type: one query, no giant id list.
    const sums = await bankingSettlement.allocationTotalsAsOf(scope, {
      targetType,
      asOf: args.asOf,
      ...(args.partyIds ? { targetIds: bases.map((b) => b.id) } : {}),
    });
    for (const b of bases) {
      const s = sums.get(b.id) ?? { settled: '0.00', refunded: '0.00' };
      const input = { partyAmount: b.partyAmount, adjustments: b.adjustments, settled: s.settled, refunded: s.refunded };
      const balance = computeTargetBalance(input);
      if (new Decimal(balance).isZero()) continue;
      out.push({
        targetType,
        targetId: b.id,
        number: b.number,
        date: b.date,
        dueDate: b.dueDate,
        partyId: b.partyId,
        partyName: b.partyName,
        partyAmount: b.partyAmount,
        adjustments: b.adjustments,
        settled: s.settled,
        refunded: s.refunded,
        balance,
        status: settlementStatusOf(input),
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------- ageing (D3)

const refDate = (i: Pick<OpenItem, 'date' | 'dueDate'>): string => i.dueDate ?? i.date;

/** D3: days past the ageing reference and the bucket. A bill due today is not late yet (T-6201), as on the overdue lists. */
function ageOf(item: OpenItem, asOf: string, basis: OutstandingBasis): { days: number; overdueDays: number; bucket: BillBucket } {
  const dueDays = daysBetween(refDate(item), asOf);
  const days = basis === 'due_date' ? dueDays : daysBetween(item.date, asOf);
  const bucket: BillBucket = basis === 'due_date' && days <= 0 ? 'not_due' : bucketOf(days);
  return { days, overdueDays: Math.max(0, dueDays), bucket };
}

export function billRowOf(item: OpenItem, asOf: string, basis: OutstandingBasis): OutstandingBillRow {
  const age = ageOf(item, asOf, basis);
  return {
    targetType: item.targetType,
    targetId: item.targetId,
    number: item.number,
    date: item.date,
    dueDate: item.dueDate,
    partyId: item.partyId,
    partyName: item.partyName,
    partyAmount: item.partyAmount,
    adjustments: item.adjustments,
    settled: item.settled,
    refunded: item.refunded,
    balance: item.balance,
    status: item.status,
    days: age.days,
    overdueDays: age.overdueDays,
    bucket: age.bucket,
  };
}

interface Buckets {
  notDue: Decimal;
  d0_30: Decimal;
  d31_60: Decimal;
  d61_90: Decimal;
  d90_plus: Decimal;
}
const emptyBuckets = (): Buckets => ({ notDue: ZERO, d0_30: ZERO, d31_60: ZERO, d61_90: ZERO, d90_plus: ZERO });
function addToBucket(b: Buckets, bucket: BillBucket, amount: Decimal): void {
  const key = bucket === 'not_due' ? 'notDue' : bucket;
  b[key] = b[key].plus(amount);
}
const bucketStrings = (b: Buckets) => ({
  d0_30: b.d0_30.toFixed(2),
  d31_60: b.d31_60.toFixed(2),
  d61_90: b.d61_90.toFixed(2),
  d90_plus: b.d90_plus.toFixed(2),
});

function metaOf(key: ReportKey, asOf: string, warnings: ReportWarning[]): ReportMeta {
  return { key, generatedAt: new Date().toISOString(), asOf, currency: 'INR', warnings };
}

function pageEnvelope(total: number, page: number, pageSize: number): { page: number; pageSize: number; total: number; totalPages: number } {
  return { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

function assertSort(view: 'party' | 'bill', sort: string | undefined): void {
  if (sort === undefined) return;
  const allowed: readonly string[] = view === 'party' ? PARTY_OUTSTANDING_SORTS : BILL_OUTSTANDING_SORTS;
  if (!allowed.includes(sort)) {
    throw new AppError('REPORTS_PARAMS_INVALID', undefined, { fieldIssues: { sort: [{ code: 'OPTION_INVALID' }] } });
  }
}

const cmpText = (a: string, b: string): number => a.localeCompare(b, 'en', { sensitivity: 'base' });
const cmpDec = (a: Decimal, b: Decimal): number => a.comparedTo(b);

async function reallocationWarnings(ctx: ReportCtx, asOf: string, today: string): Promise<ReportWarning[]> {
  if (asOf >= today) return [];
  return (await bankingSettlement.companyHasReallocations({ client: ctx.client, companyId: ctx.companyId })) ? [{ code: 'REPORTS_ASOF_REALLOCATED' }] : [];
}

// ---------------------------------------------------------------- the report

const REPORT_KEY_OF: Record<OutstandingSide, ReportKey> = { receivable: 'receivables', payable: 'payables' };

/** `GET /reports/receivables` and `/reports/payables` (D6, D7). */
export async function outstanding(ctx: ReportCtx, side: OutstandingSide, q: OutstandingQuery): Promise<OutstandingResponse> {
  const { asOf, today } = await resolveAsOf(ctx, q.asOf);
  assertSort(q.view, q.sort);
  const warnings = await reallocationWarnings(ctx, asOf, today);
  const needle = q.search?.toLocaleLowerCase();
  const min = q.minAmount ? new Decimal(q.minAmount) : null;
  const key = REPORT_KEY_OF[side];

  if (q.view === 'bill') {
    const items = await openItemsAsOf(ctx, { side, asOf, ...(q.partyId ? { partyIds: [q.partyId] } : {}) });
    let rows = items.map((i) => billRowOf(i, asOf, q.basis));
    if (needle) rows = rows.filter((r) => r.partyName.toLocaleLowerCase().includes(needle) || (r.number ?? '').toLocaleLowerCase().includes(needle));
    if (q.overdueOnly) rows = rows.filter((r) => r.overdueDays > 0);
    if (min) rows = rows.filter((r) => new Decimal(r.balance).abs().gte(min));
    if (q.bucket) rows = rows.filter((r) => r.bucket === q.bucket);

    const totals = emptyBuckets();
    let total = ZERO;
    for (const r of rows) {
      const amt = new Decimal(r.balance);
      total = total.plus(amt);
      addToBucket(totals, r.bucket, amt);
    }
    const sort = q.sort ?? 'due_date';
    rows.sort((a, b) => {
      const primary =
        sort === 'date' ? a.date.localeCompare(b.date)
        : sort === 'balance' ? cmpDec(new Decimal(b.balance), new Decimal(a.balance))
        : sort === 'party' ? cmpText(a.partyName, b.partyName)
        : (a.dueDate ?? a.date).localeCompare(b.dueDate ?? b.date);
      return primary || (a.number ?? '').localeCompare(b.number ?? '') || a.targetId.localeCompare(b.targetId);
    });
    const start = (q.page - 1) * q.pageSize;
    const response: OutstandingBillResponse = {
      view: 'bill',
      side,
      basis: q.basis,
      data: rows.slice(start, start + q.pageSize),
      ...pageEnvelope(rows.length, q.page, q.pageSize),
      totals: { total: total.toFixed(2), notDue: totals.notDue.toFixed(2), buckets: bucketStrings(totals), count: rows.length },
      meta: metaOf(key, asOf, warnings),
    };
    return response;
  }

  // ---- party view
  const sideTypes: Array<'customer' | 'supplier' | 'both'> = side === 'receivable' ? ['customer', 'both'] : ['supplier', 'both'];
  const parties = await mastersService.listPartiesForReports(ctx.client, ctx.companyId, {
    types: sideTypes,
    ...(q.partyId ? { ids: [q.partyId] } : {}),
  });
  const items = await openItemsAsOf(ctx, { side, asOf, ...(q.partyId ? { partyIds: [q.partyId] } : {}) });

  // D5: a `both` party's on-account amount is computed once on the NET ledger balance, so the receivables side
  // needs the payables open items of those parties.
  const bothIds = parties.filter((p) => p.partyType === 'both').map((p) => p.id);
  const otherOpen = new Map<string, Decimal>();
  if (side === 'receivable' && bothIds.length > 0) {
    for (const i of await openItemsAsOf(ctx, { side: 'payable', asOf, partyIds: bothIds })) {
      otherOpen.set(i.partyId, (otherOpen.get(i.partyId) ?? ZERO).plus(i.balance));
    }
  }

  const ledgerIds = parties.flatMap((p) => (p.ledgerId ? [p.ledgerId] : []));
  const ledgerBal = await accountingReports.ledgerBalancesAsOf({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor }, ledgerIds, asOf);

  const byParty = new Map<string, OpenItem[]>();
  for (const i of items) {
    const list = byParty.get(i.partyId);
    if (list) list.push(i);
    else byParty.set(i.partyId, [i]);
  }

  let rows: OutstandingPartyRow[] = [];
  for (const p of parties) {
    const own = byParty.get(p.id) ?? [];
    const buckets = emptyBuckets();
    let open = ZERO;
    let maxOverdue = 0;
    let oldest: string | null = null;
    let hasInBucket = !q.bucket;
    for (const i of own) {
      const age = ageOf(i, asOf, q.basis);
      const amt = new Decimal(i.balance);
      open = open.plus(amt);
      addToBucket(buckets, age.bucket, amt);
      maxOverdue = Math.max(maxOverdue, age.overdueDays);
      const ref = refDate(i);
      if (oldest === null || ref < oldest) oldest = ref;
      if (q.bucket && age.bucket === q.bucket) hasInBucket = true;
    }
    // Ledger sign for the side: receivable = debit positive, payable = credit positive.
    const ledger = new Decimal(p.ledgerId ? (ledgerBal.get(p.ledgerId) ?? '0') : '0');
    const sided = side === 'receivable' ? ledger : ledger.negated();
    let onAccount = ZERO;
    let onAccountSide: 'receivables' | null = null;
    if (p.partyType === 'both' && side === 'payable') onAccountSide = 'receivables';
    else if (p.partyType === 'both') onAccount = sided.minus(open.minus(otherOpen.get(p.id) ?? ZERO));
    else onAccount = sided.minus(open);

    if (own.length === 0 && onAccount.isZero()) continue; // D6: nothing to show
    if (!hasInBucket) continue;
    const net = open.plus(onAccount);
    rows.push({
      partyId: p.id,
      name: p.name,
      gstin: p.gstin,
      partyType: p.partyType,
      creditDays: p.creditDays,
      email: p.email,
      phone: p.phone,
      openTotal: open.toFixed(2),
      notDue: buckets.notDue.toFixed(2),
      buckets: bucketStrings(buckets),
      onAccount: onAccount.toFixed(2),
      onAccountSide,
      netOutstanding: net.toFixed(2),
      oldestDueDate: oldest,
      maxOverdueDays: maxOverdue,
      openCount: own.length,
    });
  }

  if (needle) rows = rows.filter((r) => r.name.toLocaleLowerCase().includes(needle) || (r.gstin ?? '').toLocaleLowerCase().includes(needle));
  if (q.overdueOnly) rows = rows.filter((r) => r.maxOverdueDays > 0);
  if (min) rows = rows.filter((r) => new Decimal(r.netOutstanding).abs().gte(min));

  const sums = emptyBuckets();
  let openTotal = ZERO;
  let onAccountTotal = ZERO;
  let netTotal = ZERO;
  let openCount = 0;
  for (const r of rows) {
    openTotal = openTotal.plus(r.openTotal);
    onAccountTotal = onAccountTotal.plus(r.onAccount);
    netTotal = netTotal.plus(r.netOutstanding);
    openCount += r.openCount;
    sums.notDue = sums.notDue.plus(r.notDue);
    for (const k of BUCKET_KEYS) sums[k] = sums[k].plus(r.buckets[k]);
  }

  const sort = q.sort ?? 'net_outstanding';
  rows.sort((a, b) => {
    const primary =
      sort === 'name' ? cmpText(a.name, b.name)
      : sort === 'max_overdue' ? b.maxOverdueDays - a.maxOverdueDays
      : cmpDec(new Decimal(b.netOutstanding), new Decimal(a.netOutstanding));
    return primary || cmpText(a.name, b.name) || a.partyId.localeCompare(b.partyId);
  });
  const start = (q.page - 1) * q.pageSize;
  const pageRows = rows.slice(start, start + q.pageSize);
  // T-1712 D10: the collection status of the parties on this page (additive optional fields).
  const pageIds = pageRows.map((r) => r.partyId);
  const lastReminders = side === 'receivable' ? await remindersRepository.lastSentByParty(ctx.client, ctx.companyId, pageIds) : new Map<string, Date>();
  const followUps = await followUpsRepository.earliestOpenByParty(ctx.client, ctx.companyId, side, pageIds);
  for (const r of pageRows) {
    r.lastReminderAt = lastReminders.get(r.partyId)?.toISOString() ?? null;
    r.openFollowUp = followUps.get(r.partyId) ?? null;
  }
  const response: OutstandingPartyResponse = {
    view: 'party',
    side,
    basis: q.basis,
    data: pageRows,
    ...pageEnvelope(rows.length, q.page, q.pageSize),
    totals: {
      openTotal: openTotal.toFixed(2),
      notDue: sums.notDue.toFixed(2),
      buckets: bucketStrings(sums),
      onAccount: onAccountTotal.toFixed(2),
      netOutstanding: netTotal.toFixed(2),
      openCount,
      partyCount: rows.length,
    },
    meta: metaOf(key, asOf, warnings),
  };
  return response;
}

// ---------------------------------------------------------------- due dates (D8)

/** `GET /reports/due-dates`: open items grouped by due date, with the overdue block first, as at today. */
export async function dueDates(ctx: ReportCtx, q: DueDatesQuery): Promise<DueDatesResponse> {
  const issues: Record<string, { code: 'DATE_INVALID' | 'DATE_RANGE_INVALID' }[]> = {};
  if (!isValidIsoDate(q.from)) issues.from = [{ code: 'DATE_INVALID' }];
  if (!isValidIsoDate(q.to)) issues.to = [{ code: 'DATE_INVALID' }];
  if (Object.keys(issues).length === 0 && q.from > q.to) issues.to = [{ code: 'DATE_RANGE_INVALID' }];
  if (Object.keys(issues).length > 0) throw new AppError('ACCOUNTING_RANGE_INVALID', undefined, { fieldIssues: issues });
  if (daysBetween(q.from, q.to) + 1 > DUE_DATES_MAX_DAYS) {
    throw new AppError('REPORTS_RANGE_TOO_LONG', { maxDays: DUE_DATES_MAX_DAYS }, { fieldIssues: { to: [{ code: 'TOO_LARGE' }] } });
  }

  const today = await repository.today(ctx.client);
  const items = (await openItemsAsOf(ctx, { side: q.side, asOf: today, ...(q.partyId ? { partyIds: [q.partyId] } : {}) })).filter((i) =>
    new Decimal(i.balance).isPositive(),
  );
  const byNumber = (a: OutstandingBillRow, b: OutstandingBillRow): number =>
    (a.number ?? '').localeCompare(b.number ?? '') || a.targetId.localeCompare(b.targetId);

  const overdue: OutstandingBillRow[] = [];
  const byDate = new Map<string, OutstandingBillRow[]>();
  for (const i of items) {
    const ref = refDate(i);
    const row = billRowOf(i, today, 'due_date');
    if (ref < q.from) {
      if (q.includeOverdue) overdue.push(row);
    } else if (ref <= q.to) {
      const list = byDate.get(ref);
      if (list) list.push(row);
      else byDate.set(ref, [row]);
    }
  }
  const sum = (rows: OutstandingBillRow[]): string => rows.reduce((t, r) => t.plus(r.balance), ZERO).toFixed(2);
  overdue.sort((a, b) => (a.dueDate ?? a.date).localeCompare(b.dueDate ?? b.date) || byNumber(a, b));
  return {
    meta: metaOf('due_dates', today, []),
    side: q.side,
    overdue: { count: overdue.length, total: sum(overdue), items: overdue },
    days: [...byDate.keys()].sort().map((date) => {
      const rows = byDate.get(date)!.sort(byNumber);
      return { date, items: rows, total: sum(rows) };
    }),
  };
}
