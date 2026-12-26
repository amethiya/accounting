import {
  allocationEffectFor,
  computeTargetBalance,
  settlementStatusOf,
  type AllocationEffect,
  type AllocationInput,
  type AllocationTargetType,
  type BankingIssue,
  type OpenItem,
  type OpenItemsQuery,
  type OpenItemsResponse,
  SETTLEMENT_BASE_LIMIT,
  type SettlementBase,
  type SettlementBaseFilter,
  type SettlementStatus,
  type SettlementView,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './banking.allocations.repository.js';
import * as onAccountRepo from './banking.on-account.repository.js';
import type { BankingCtx } from './banking.types.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import * as expensesService from '../expenses/expenses.documents.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as purchaseBills from '../purchase/purchase.bills.service.js';
import * as salesInvoices from '../sales/sales.invoices.service.js';

/**
 * T-1602: open items and settlement reads, and the allocation checks T-1603 posts with. Every function runs in
 * the CALLER's transaction through `ctx.client` and never begins or commits. The base figure of each document
 * comes from its owning module's public service (D1, HANDOFF section 3.1); banking adds only its own live
 * allocation sums and computes the balance one way (`computeTargetBalance`, T-1601 D5). Money is decimal.js.
 */

const ALL_TARGET_TYPES: readonly AllocationTargetType[] = ['sales_invoice', 'purchase_bill', 'expense'];

/** D1: the owning module answers for its own documents. */
async function fetchBases(ctx: BankingCtx, targetType: AllocationTargetType, filter: SettlementBaseFilter): Promise<SettlementBase[]> {
  switch (targetType) {
    case 'sales_invoice':
      return salesInvoices.listInvoicesForSettlement(ctx, filter);
    case 'purchase_bill':
      return purchaseBills.listBillsForSettlement(ctx, filter);
    case 'expense':
      return expensesService.listPayablesForSettlement(ctx, filter);
  }
}

export interface TargetState {
  targetType: AllocationTargetType;
  id: string;
  number: string | null;
  date: string;
  dueDate: string | null;
  partyId: string;
  partyName: string;
  docStatus: string;
  partyAmount: string;
  adjustments: string;
  settled: string;
  refunded: string;
  pendingAllocated: string;
  /** Signed: below zero is a credit (refund due). */
  balance: string;
  status: SettlementStatus;
}

/** D2: base figures from the owner plus banking's live allocation sums of posted documents (drafts shown as pending). */
async function loadTargets(
  ctx: BankingCtx,
  targetType: AllocationTargetType,
  filter: SettlementBaseFilter,
  excludeDocumentId: string | null,
): Promise<TargetState[]> {
  const bases = await fetchBases(ctx, targetType, filter);
  const sums = await repo.sumLiveAllocations(ctx.client, ctx.companyId, targetType, bases.map((b) => b.id), excludeDocumentId);
  return bases.map((b) => {
    const s = sums.get(b.id) ?? repo.ZERO_SUMS;
    const input = { partyAmount: b.partyAmount, adjustments: b.adjustments, settled: s.settled, refunded: s.refunded };
    return {
      targetType,
      id: b.id,
      number: b.number,
      date: b.date,
      dueDate: b.dueDate,
      partyId: b.partyId,
      partyName: b.partyName,
      docStatus: b.status,
      partyAmount: b.partyAmount,
      adjustments: b.adjustments,
      settled: s.settled,
      refunded: s.refunded,
      pendingAllocated: new Decimal(s.pending).toFixed(2),
      balance: computeTargetBalance(input),
      status: settlementStatusOf(input),
    };
  });
}

/** T-5502, T-5503: posted documents that are partly paid, up to `upTo` still unpaid. Ones with money waiting on a draft are left out. */
export async function listPartlyPaid(ctx: BankingCtx, targetType: AllocationTargetType, upTo?: string): Promise<TargetState[]> {
  const out: TargetState[] = [];
  for (let offset = 0; ; offset += SETTLEMENT_BASE_LIMIT) {
    const page = await loadTargets(ctx, targetType, { status: 'posted', offset }, null);
    out.push(
      ...page.filter((t) => {
        const balance = new Decimal(t.balance);
        return balance.gt(0) && balance.lt(t.partyAmount) && (upTo === undefined || balance.lte(upTo)) && new Decimal(t.pendingAllocated).isZero();
      }),
    );
    if (page.length < SETTLEMENT_BASE_LIMIT) return out;
  }
}

/** T-6201: posted documents past their due date with money still to pay. One that is paid, or has a credit, is not overdue. */
export async function listOverdueIds(ctx: BankingCtx, targetType: AllocationTargetType): Promise<string[]> {
  const today = await repo.today(ctx.client);
  const out: string[] = [];
  for (let offset = 0; ; offset += SETTLEMENT_BASE_LIMIT) {
    const page = await loadTargets(ctx, targetType, { status: 'posted', offset }, null);
    out.push(...page.filter((t) => t.dueDate !== null && t.dueDate < today && new Decimal(t.balance).gt(0)).map((t) => t.id));
    if (page.length < SETTLEMENT_BASE_LIMIT) return out;
  }
}

// ------------------------------------------------------------ direction rules (D3)

/**
 * D3: what each document type does to each kind of target. A receipt settles sales invoices and refunds a credit
 * on purchase bills and payable expenses; a payment is the mirror (Q-BNK-12 A). A contra takes no allocations.
 */
export function allowedTargets(docType: 'receipt' | 'payment'): Readonly<Record<AllocationTargetType, AllocationEffect>> {
  return docType === 'receipt'
    ? { sales_invoice: 'settle', purchase_bill: 'refund', expense: 'refund' }
    : { sales_invoice: 'refund', purchase_bill: 'settle', expense: 'settle' };
}

/** Does an open item with this sign fit the direction? Receipt: invoice owing, or bill/expense in credit. */
function fitsDirection(direction: 'receipt' | 'payment', targetType: AllocationTargetType, balance: string): boolean {
  return allocationEffectFor(balance) === allowedTargets(direction)[targetType];
}

// ------------------------------------------------------------ locking (D5)

export interface TargetRef {
  targetType: AllocationTargetType;
  targetId: string;
}

/**
 * D5: advisory transaction locks on `(company, target type, target id)`, taken in sorted order (no deadlock
 * between two postings with overlapping targets), held to the end of the caller's transaction, before balances
 * are recomputed. No row lock on another module's table.
 */
export async function lockTargets(ctx: Pick<BankingCtx, 'client' | 'companyId'>, targets: readonly TargetRef[]): Promise<void> {
  const keys = [...new Set(targets.map((t) => `banking-alloc:${ctx.companyId}:${t.targetType}:${t.targetId}`))].sort();
  for (const key of keys) await repo.advisoryXactLock(ctx.client, key);
}

// ------------------------------------------------------------ validateAllocations (D4)

export interface AllocatingDocument {
  /** The banking document being saved or posted; its own pending rows do not count as "elsewhere". Absent on create. */
  id?: string | undefined;
  docType: 'receipt' | 'payment';
  partyId: string;
  amount: string;
}

export interface ResolvedAllocation {
  lineNo: number;
  targetType: AllocationTargetType;
  targetId: string;
  targetNumber: string;
  targetDate: string;
  effect: AllocationEffect;
  amount: string;
  /** The target's balance when validated (signed). */
  currentBalance: string;
  status: SettlementStatus;
}

export interface ValidatedAllocations {
  rows: ResolvedAllocation[];
  warnings: BankingIssue[];
}

const targetInvalid = (lineNo: number, reason: string) => new AppError('BANKING_ALLOCATION_TARGET_INVALID', { lineNo, reason });

/**
 * D4: resolves each target through its owner (missing -> `not_found`; draft, voided or discarded -> `not_posted`;
 * another party's -> `other_party`; wrong sign for the document type -> `wrong_direction`; repeated -> `duplicate`),
 * derives `effect`, and checks the total against the document amount. `save` mode: an amount above the balance is
 * a warning and allocations pending on other drafts are warned about; `post` mode: the targets are locked first
 * and an amount above the balance is blocking.
 */
export async function validateAllocations(
  ctx: BankingCtx,
  doc: AllocatingDocument,
  allocations: readonly AllocationInput[],
  opts: { mode: 'save' | 'post' },
): Promise<ValidatedAllocations> {
  if (opts.mode === 'post') await lockTargets(ctx, allocations);

  const states = new Map<string, TargetState>();
  for (const type of ALL_TARGET_TYPES) {
    const ids = [...new Set(allocations.filter((a) => a.targetType === type).map((a) => a.targetId))];
    if (ids.length === 0) continue;
    for (const s of await loadTargets(ctx, type, { ids }, doc.id ?? null)) states.set(`${type}:${s.id}`, s);
  }

  const allowed = allowedTargets(doc.docType);
  const seen = new Set<string>();
  const rows: ResolvedAllocation[] = [];
  const warnings: BankingIssue[] = [];
  let total = new Decimal(0);

  allocations.forEach((a, i) => {
    const lineNo = i + 1;
    const key = `${a.targetType}:${a.targetId}`;
    const amount = new Decimal(a.amount);
    if (!amount.gt(0)) throw targetInvalid(lineNo, 'amount_invalid');
    if (seen.has(key)) throw targetInvalid(lineNo, 'duplicate');
    seen.add(key);
    const target = states.get(key);
    if (!target) throw targetInvalid(lineNo, 'not_found');
    if (target.docStatus !== 'posted' || target.number === null) throw targetInvalid(lineNo, 'not_posted');
    if (target.partyId !== doc.partyId) throw targetInvalid(lineNo, 'other_party');
    // A zero balance has no direction of its own: it takes the document type's, and fails the balance check below.
    const balanceDec = new Decimal(target.balance);
    if (!balanceDec.isZero() && allocationEffectFor(target.balance) !== allowed[a.targetType]) throw targetInvalid(lineNo, 'wrong_direction');
    const effect = allowed[a.targetType];
    const room = balanceDec.abs();

    if (amount.gt(room)) {
      const params = { targetNumber: target.number, balance: room.toFixed(2) };
      if (opts.mode === 'post') throw new AppError('BANKING_ALLOCATION_EXCEEDS_BALANCE', { lineNo, ...params });
      warnings.push({ code: 'BANKING_ALLOCATION_EXCEEDS_BALANCE', params, lineNo });
    }
    if (opts.mode === 'save' && new Decimal(target.pendingAllocated).gt(0)) {
      warnings.push({ code: 'BANKING_ALLOCATION_PENDING_ELSEWHERE', params: { amount: target.pendingAllocated }, lineNo });
    }
    total = total.plus(amount);
    rows.push({
      lineNo,
      targetType: a.targetType,
      targetId: a.targetId,
      targetNumber: target.number,
      targetDate: target.date,
      effect,
      amount: amount.toFixed(2),
      currentBalance: target.balance,
      status: target.status,
    });
  });

  if (total.gt(new Decimal(doc.amount))) {
    throw new AppError('BANKING_ALLOCATION_EXCEEDS_AMOUNT', { allocated: total.toFixed(2), amount: new Decimal(doc.amount).toFixed(2) });
  }
  return { rows, warnings };
}

// ------------------------------------------------------------ reads

function overdueDaysOf(dueDate: string | null, today: string, balance: string): number {
  if (!dueDate || new Decimal(balance).lte(0) || today <= dueDate) return 0;
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86_400_000);
}

const byDueDateThenNumber = (a: TargetState, b: TargetState): number => {
  const ka = a.dueDate ?? '9999-12-31';
  const kb = b.dueDate ?? '9999-12-31';
  if (ka !== kb) return ka < kb ? -1 : 1;
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return (a.number ?? '').localeCompare(b.number ?? '', 'en', { numeric: true });
};

/** #1: what one party owes per document (and is owed), oldest due first, zero balances omitted. */
export async function getOpenItems(ctx: BankingCtx, query: OpenItemsQuery): Promise<OpenItemsResponse> {
  let party;
  try {
    party = await mastersService.getParty(ctx.client, ctx.companyId, query.partyId);
  } catch (err) {
    if (err instanceof AppError && err.reason === 'MASTERS_PARTY_NOT_FOUND') throw new AppError('BANKING_PARTY_INVALID');
    throw err;
  }
  if (party.status !== 'active') throw new AppError('BANKING_PARTY_INVALID');

  const today = await repo.today(ctx.client);
  const all: TargetState[] = [];
  for (const type of ALL_TARGET_TYPES) {
    all.push(...(await loadTargets(ctx, type, { partyId: party.id, status: 'posted' }, query.excludeDocumentId ?? null)));
  }

  const open = all.filter((t) => !new Decimal(t.balance).isZero()).sort(byDueDateThenNumber);
  const shown = query.direction ? open.filter((t) => fitsDirection(query.direction!, t.targetType, t.balance)) : open;
  const items: OpenItem[] = shown.map((t) => ({
    targetType: t.targetType,
    targetId: t.id,
    number: t.number ?? '',
    date: t.date,
    dueDate: t.dueDate,
    overdueDays: overdueDaysOf(t.dueDate, today, t.balance),
    partyAmount: t.partyAmount,
    adjustments: t.adjustments,
    settled: t.settled,
    refunded: t.refunded,
    balance: t.balance,
    pendingAllocated: t.pendingAllocated,
    status: t.status,
    effect: allocationEffectFor(t.balance),
  }));

  // Owed to us: invoices with a balance, and bills or expenses in credit. Owed by us: the mirror.
  let receivable = new Decimal(0);
  let payable = new Decimal(0);
  // Ledger view, debit positive: invoices owe us (+), bills and expenses we owe (-).
  let documentNet = new Decimal(0);
  for (const t of all) {
    const bal = new Decimal(t.balance);
    const isSale = t.targetType === 'sales_invoice';
    documentNet = documentNet.plus(isSale ? bal : bal.negated());
    if (isSale === bal.gt(0)) receivable = receivable.plus(bal.abs());
    else payable = payable.plus(bal.abs());
  }

  const ledgerBalance = party.ledgerId ? await accountingService.getLedgerClosingBalance(ctx, party.ledgerId, today) : '0.00';
  return {
    party: { id: party.id, name: party.name, type: party.partyType, gstin: party.gstin },
    items,
    totals: { receivable: receivable.toFixed(2), payable: payable.toFixed(2) },
    partyLedgerBalance: new Decimal(ledgerBalance).toFixed(2),
    unallocatedFromOtherSources: new Decimal(ledgerBalance).minus(documentNet).toFixed(2),
  };
}

/**
 * #2-#4: the payments panel of the given documents. Unknown, other-company, draft and voided ids are absent
 * (never an error); the owner's company-scoped query is the tenant boundary.
 */
export async function getSettlements(ctx: BankingCtx, targetType: AllocationTargetType, ids: string[]): Promise<SettlementView[]> {
  const states = (await loadTargets(ctx, targetType, { ids: [...new Set(ids)] }, null))
    .filter((t) => t.docStatus === 'posted' && t.number !== null)
    .sort(byDueDateThenNumber);
  const ids2 = states.map((s) => s.id);
  const rows = await repo.listTargetAllocations(ctx.client, ctx.companyId, targetType, ids2);
  // T-4203 D6: matches of on-account vouchers show as posted rows with `source: 'voucher'` (T-4202 D2).
  const matches = await onAccountRepo.listLiveByTargets(ctx.client, ctx.companyId, targetType, ids2);
  const vouchers = new Map<string, accountingService.SettleableVoucher>();
  for (const vid of new Set(matches.map((m) => m.voucherId))) {
    const v = await accountingService.getVoucherForSettlement(ctx, vid);
    if (v) vouchers.set(vid, v);
  }
  return states.map((t) => ({
    targetType,
    targetId: t.id,
    number: t.number ?? '',
    partyAmount: t.partyAmount,
    adjustments: t.adjustments,
    balance: t.balance,
    status: t.status,
    allocations: [
      ...rows
        .filter((r) => r.targetId === t.id)
        .map((r) => ({
          documentId: r.documentId,
          docType: r.docType,
          number: r.number,
          date: r.date,
          amount: r.amount,
          effect: r.effect,
          state: r.state,
          instrument: r.instrument,
          chequeNumber: r.chequeNumber,
          source: 'banking' as const,
          voucherId: null,
          voucherType: null,
        })),
      ...matches
        .filter((m) => m.targetId === t.id && vouchers.has(m.voucherId))
        .map((m) => {
          const v = vouchers.get(m.voucherId)!;
          return {
            documentId: v.id,
            docType: m.side === 'credit' ? ('receipt' as const) : ('payment' as const),
            number: v.number,
            date: v.date,
            amount: m.amount,
            effect: m.effect,
            state: 'posted' as const,
            instrument: 'other' as const,
            chequeNumber: null,
            source: 'voucher' as const,
            voucherId: v.id,
            voucherType: v.voucherType as 'receipt' | 'payment' | 'journal',
          };
        }),
    ],
  }));
}

/** T-4203 D7: the number of one target (invoice, bill or expense) through its owner, for messages. Empty when unknown. */
export async function targetNumberOf(ctx: BankingCtx, targetType: AllocationTargetType, targetId: string): Promise<string> {
  try {
    return (await fetchBases(ctx, targetType, { ids: [targetId] }))[0]?.number ?? '';
  } catch {
    return '';
  }
}

// ------------------------------------------------------------ as-at reads (T-1710)

/** T-1710 D2: settled and refunded sums per target as at a date (see the repository for the cut rules). Read-only. */
export async function allocationTotalsAsOf(
  ctx: Pick<BankingCtx, 'client' | 'companyId'>,
  args: { targetType: AllocationTargetType; asOf: string; targetIds?: string[] },
): Promise<Map<string, { settled: string; refunded: string }>> {
  return repo.sumAllocationsAsOf(ctx.client, ctx.companyId, args.targetType, args.asOf, args.targetIds ?? null);
}

/** T-1710 D1: does the company have reallocations (as-at replay then uses current targets)? */
export async function companyHasReallocations(ctx: Pick<BankingCtx, 'client' | 'companyId'>): Promise<boolean> {
  return repo.hasReallocations(ctx.client, ctx.companyId);
}

/** T-6703: the same settlements as `allocationTotalsAsOf`, one row per change and day. */
export async function allocationEvents(
  ctx: Pick<BankingCtx, 'client' | 'companyId'>,
  args: { targetType: AllocationTargetType; asOf: string },
): Promise<repo.AllocationEvent[]> {
  return repo.listAllocationEvents(ctx.client, ctx.companyId, args.targetType, args.asOf);
}
