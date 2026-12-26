import type {
  AllocationEffect,
  AllocationInput,
  AllocationTargetType,
  OnAccountItem,
  OnAccountListQuery,
  OnAccountListResponse,
  PutVoucherSettlementsBody,
  VoucherSettlementDetail,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import { createHash } from 'node:crypto';

import * as repo from './banking.on-account.repository.js';
import { lockTargets, validateAllocations } from './banking.settlement.service.js';
import type { BankingCtx } from './banking.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import { recordOn } from '../audit/audit.service.js';
import * as expensesService from '../expenses/expenses.documents.service.js';
import * as masters from '../masters/masters.service.js';
import * as purchaseBills from '../purchase/purchase.bills.service.js';
import * as reviewService from '../review/review.service.js';
import * as salesInvoices from '../sales/sales.invoices.service.js';

/**
 * T-4203: settle-on-account. Lists every amount sitting on a party's ledger that no invoice, bill or expense
 * accounts for (statement-posted and manual receipt, payment and journal vouchers with exactly one party line, plus
 * Banking receipts and payments left partly unallocated) and matches voucher money to documents. A match changes
 * open balances only: the books (vouchers, journal lines, trial balance) are never touched (Q-FU-01 A). Every
 * function runs in the CALLER's transaction through `ctx.client`. Money is decimal.js.
 */

const ZERO = new Decimal(0);
const RELEASED_LIMIT = 50;
const money = (d: Decimal.Value): string => new Decimal(d).toFixed(2);

type Voucher = accountingService.SettleableVoucher;

interface PartyLine {
  partyId: string;
  partyName: string;
  lineNo: number;
  side: 'credit' | 'debit';
  amount: string;
}

// ------------------------------------------------------------ the one party line of a voucher (D1 a)

/** The voucher's party lines, mapped through the party ledgers (masters' public read). */
async function partyLinesOf(ctx: BankingCtx, voucher: Voucher, known?: ReadonlyMap<string, { partyId: string; name: string }>): Promise<PartyLine[]> {
  const byLedger =
    known ??
    new Map(
      (await masters.getPartiesByLedgerIds(ctx.client, ctx.companyId, [...new Set(voucher.lines.map((l) => l.ledgerId))])).map((p) => [p.ledgerId, p]),
    );
  const out: PartyLine[] = [];
  for (const l of voucher.lines) {
    const p = byLedger.get(l.ledgerId);
    if (!p) continue;
    const debit = new Decimal(l.debit);
    const credit = new Decimal(l.credit);
    if (debit.isZero() && credit.isZero()) continue;
    out.push({
      partyId: p.partyId,
      partyName: p.name,
      lineNo: l.lineNo,
      side: debit.gt(0) ? 'debit' : 'credit',
      amount: money(debit.gt(0) ? debit : credit),
    });
  }
  return out;
}

const notSettleable = (reason: 'not_posted' | 'voided' | 'reversed' | 'owned_by_document' | 'no_party_line' | 'many_party_lines' | 'wrong_type') =>
  new AppError('BANKING_VOUCHER_NOT_SETTLEABLE', { reason });

/** For a module that posts a voucher and matches it itself: the source type it registered. Never taken from a request. */
export interface OwnedMatch {
  ownedBy?: string;
}

/** D1 a: the checks a voucher must pass; returns its single party line. */
async function settleableLineOf(ctx: BankingCtx, v: Voucher, opts: OwnedMatch = {}): Promise<PartyLine> {
  if (v.status === 'voided') throw notSettleable('voided');
  if (v.status !== 'posted') throw notSettleable('not_posted');
  if (v.reversed) throw notSettleable('reversed');
  if (v.sourceType !== null && v.sourceType !== 'statement_txn' && v.sourceType !== opts.ownedBy) throw notSettleable('owned_by_document');
  if (v.voucherType !== 'receipt' && v.voucherType !== 'payment' && v.voucherType !== 'journal') throw notSettleable('wrong_type');
  const lines = await partyLinesOf(ctx, v);
  if (lines.length === 0) throw notSettleable('no_party_line');
  if (lines.length > 1) throw notSettleable('many_party_lines');
  return lines[0]!;
}

async function loadVoucher(ctx: BankingCtx, voucherId: string, forUpdate: boolean): Promise<Voucher> {
  const v = await accountingService.getVoucherForSettlement(ctx, voucherId, { forUpdate });
  if (!v) throw new AppError('ACCOUNTING_VOUCHER_NOT_FOUND');
  return v;
}

/** The banking document type a voucher side behaves as (D2): money received is a receipt, money paid a payment. */
export const docTypeOfSide = (side: 'credit' | 'debit'): 'receipt' | 'payment' => (side === 'credit' ? 'receipt' : 'payment');

/** T-4901: how much of each voucher is matched to documents (absent = nothing), for a module that shows its own vouchers. Read-only. */
export async function matchedByVoucher(ctx: Pick<BankingCtx, 'client' | 'companyId'>, voucherIds: string[]): Promise<Map<string, string>> {
  return repo.sumLiveByVoucher(ctx.client, ctx.companyId, voucherIds);
}

/** For the controller's posted-change gate: which document type this voucher's matching behaves as. Throws as the detail does. */
export async function settlementDocType(ctx: BankingCtx, voucherId: string): Promise<'receipt' | 'payment'> {
  const v = await loadVoucher(ctx, voucherId, false);
  return docTypeOfSide((await settleableLineOf(ctx, v)).side);
}

/**
 * Whether a posted change on this side is the managing firm's and the caller is not acting through it (practice control, D5).
 * The same check the PUT gate runs, as a fact instead of an error, so every `banking.view` user can read it.
 */
export async function postedChangeBlocked(ctx: BankingCtx, docType: 'receipt' | 'payment'): Promise<boolean> {
  try {
    await reviewService.assertPostedChangeAllowed({ client: ctx.client, companyId: ctx.companyId, via: ctx.via }, docType);
    return false;
  } catch (error) {
    if (error instanceof AppError && error.reason === 'REVIEW_PRACTICE_CONTROLLED') return true;
    throw error;
  }
}

// ------------------------------------------------------------ list (#1)

const originOf = (v: Voucher): 'statement' | 'manual' => (v.sourceType === 'statement_txn' ? 'statement' : 'manual');

/** Newest first, then number descending, then id. */
const newestFirst = (a: OnAccountItem, b: OnAccountItem): number => {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  const n = (b.number ?? '').localeCompare(a.number ?? '', 'en', { numeric: true });
  return n !== 0 ? n : a.id.localeCompare(b.id);
};

type OnAccountFilter = Pick<OnAccountListQuery, 'partyId' | 'side' | 'origin' | 'from' | 'to'> & { onlyUnsettled: boolean };

/** Every on-account amount that fits, newest first, unpaged. Read-only; needs no caller rights beyond the company. */
export async function gatherOnAccount(db: Pick<BankingCtx, 'client' | 'companyId'>, query: OnAccountFilter): Promise<OnAccountItem[]> {
  const ctx = db as BankingCtx;
  const { onlyUnsettled } = query;
  const everyParty = await masters.listPartiesWithLedgers(ctx.client, ctx.companyId);
  const allByLedger = new Map(everyParty.map((p) => [p.ledgerId, p]));
  const parties = query.partyId ? everyParty.filter((p) => p.partyId === query.partyId) : everyParty;
  const byLedger = new Map(parties.map((p) => [p.ledgerId, p]));
  const items: OnAccountItem[] = [];

  // (a) vouchers with exactly one party line
  const vouchers = await accountingService.listSettleableVouchers(ctx, {
    ledgerIds: [...byLedger.keys()],
    ...(query.from ? { from: query.from } : {}),
    ...(query.to ? { to: query.to } : {}),
  });
  const settledByVoucher = await repo.sumLiveByVoucher(ctx.client, ctx.companyId, vouchers.map((v) => v.id));
  for (const v of vouchers) {
    // Exactly one party line on the whole voucher, whichever party the filter names (D1 a).
    const all = await partyLinesOf(ctx, v, allByLedger);
    if (all.length !== 1 || !parties.some((p) => p.partyId === all[0]!.partyId)) continue;
    const line = all[0]!;
    const settled = new Decimal(settledByVoucher.get(v.id) ?? 0);
    const unsettled = Decimal.max(ZERO, new Decimal(line.amount).minus(settled));
    items.push({
      kind: 'voucher',
      id: v.id,
      voucherId: v.id,
      number: v.number,
      date: v.date,
      voucherType: v.voucherType as 'receipt' | 'payment' | 'journal',
      origin: originOf(v),
      partyId: line.partyId,
      partyName: line.partyName,
      side: line.side,
      amount: line.amount,
      settled: money(settled),
      unsettled: money(unsettled),
      narration: v.narration,
      bankingDocType: null,
    });
  }

  // (b) Banking receipts and payments left partly unallocated (listed only)
  const nameOf = new Map(parties.map((p) => [p.partyId, p.name]));
  for (const d of await repo.listBankingOnAccount(ctx.client, ctx.companyId, {
    partyId: query.partyId,
    from: query.from,
    to: query.to,
    onlyUnsettled,
  })) {
    const name = nameOf.get(d.partyId);
    if (name === undefined) continue;
    items.push({
      kind: 'banking_document',
      id: d.id,
      voucherId: d.voucherId,
      number: d.number,
      date: d.date,
      voucherType: d.docType,
      origin: 'banking',
      partyId: d.partyId,
      partyName: name,
      side: d.docType === 'receipt' ? 'credit' : 'debit',
      amount: money(d.amount),
      settled: money(d.allocatedTotal),
      unsettled: money(d.onAccountAmount),
      narration: d.narration,
      bankingDocType: d.docType,
    });
  }

  return items
    .filter((i) => !onlyUnsettled || new Decimal(i.unsettled).gt(0))
    .filter((i) => !query.side || i.side === query.side)
    .filter((i) => !query.origin || i.origin === query.origin)
    .sort(newestFirst);
}

export async function listOnAccount(ctx: BankingCtx, query: OnAccountListQuery): Promise<OnAccountListResponse> {
  const shown = await gatherOnAccount(ctx, { ...query, onlyUnsettled: query.onlyUnsettled === 'true' });
  let credit = ZERO;
  let debit = ZERO;
  for (const i of shown) {
    if (i.side === 'credit') credit = credit.plus(i.unsettled);
    else debit = debit.plus(i.unsettled);
  }
  const start = (query.page - 1) * query.pageSize;
  const total = shown.length;
  return {
    data: shown.slice(start, start + query.pageSize),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    totals: { unsettledCredit: money(credit), unsettledDebit: money(debit) },
    practiceControl: { receipt: await postedChangeBlocked(ctx, 'receipt'), payment: await postedChangeBlocked(ctx, 'payment') },
  };
}

// ------------------------------------------------------------ detail (#2)

/** D4: sha256 of the sorted live rows `id:amount`; no version column needed. */
function tokenOf(rows: readonly repo.SettlementRow[]): string {
  const text = [...rows].sort((a, b) => (a.id < b.id ? -1 : 1)).map((r) => `${r.id}:${r.amount}`).join(',');
  return createHash('sha256').update(text).digest('hex');
}

const TARGET_OWNERS = {
  sales_invoice: (ctx: BankingCtx, ids: string[]) => salesInvoices.listInvoicesForSettlement(ctx, { ids }),
  purchase_bill: (ctx: BankingCtx, ids: string[]) => purchaseBills.listBillsForSettlement(ctx, { ids }),
  expense: (ctx: BankingCtx, ids: string[]) => expensesService.listPayablesForSettlement(ctx, { ids }),
} as const;

async function targetInfo(ctx: BankingCtx, rows: readonly repo.SettlementRow[]): Promise<Map<string, { number: string; date: string }>> {
  const out = new Map<string, { number: string; date: string }>();
  for (const type of ['sales_invoice', 'purchase_bill', 'expense'] as const) {
    const ids = [...new Set(rows.filter((r) => r.targetType === type).map((r) => r.targetId))];
    if (ids.length === 0) continue;
    for (const b of await TARGET_OWNERS[type](ctx, ids)) out.set(`${type}:${b.id}`, { number: b.number ?? '', date: b.date });
  }
  return out;
}

async function detailOf(ctx: BankingCtx, v: Voucher, line: PartyLine): Promise<VoucherSettlementDetail> {
  const live = await repo.listLive(ctx.client, ctx.companyId, v.id);
  const released = await repo.listReleased(ctx.client, ctx.companyId, v.id, RELEASED_LIMIT);
  const info = await targetInfo(ctx, [...live, ...released]);
  const lineOf = (r: repo.SettlementRow) => ({
    targetType: r.targetType,
    targetId: r.targetId,
    number: info.get(`${r.targetType}:${r.targetId}`)?.number ?? '',
    date: info.get(`${r.targetType}:${r.targetId}`)?.date ?? v.date,
    amount: r.amount,
    effect: r.effect,
  });
  const settled = live.reduce((s, r) => s.plus(r.amount), ZERO);
  const item: OnAccountItem = {
    kind: 'voucher',
    id: v.id,
    voucherId: v.id,
    number: v.number,
    date: v.date,
    voucherType: v.voucherType as 'receipt' | 'payment' | 'journal',
    origin: originOf(v),
    partyId: line.partyId,
    partyName: line.partyName,
    side: line.side,
    amount: line.amount,
    settled: money(settled),
    unsettled: money(Decimal.max(ZERO, new Decimal(line.amount).minus(settled))),
    narration: v.narration,
    bankingDocType: null,
  };
  return {
    item,
    settlements: live.map(lineOf),
    released: released.map((r) => ({ ...lineOf(r), releasedAt: r.releasedAt ?? '', releaseReason: r.releaseReason ?? 'reallocated' })),
    token: tokenOf(live),
    postedChangeBlocked: await postedChangeBlocked(ctx, docTypeOfSide(line.side)),
  };
}

export async function getVoucherSettlements(ctx: BankingCtx, voucherId: string, opts: OwnedMatch = {}): Promise<VoucherSettlementDetail> {
  const v = await loadVoucher(ctx, voucherId, false);
  return detailOf(ctx, v, await settleableLineOf(ctx, v, opts));
}

// ------------------------------------------------------------ replace-set write (#3)

const keyOf = (type: string, id: string): string => `${type}:${id}`;

/**
 * D4: replaces the live set of matches. Locks the voucher, then the targets in sorted order; checks the token; rows
 * not in the new set are released `reallocated`, changed amounts release the old row and insert a new one,
 * unchanged rows stay. The new rows are validated through the same validator receipts and payments use (D2) in post
 * mode, after the released rows no longer count. An identical set changes and audits nothing. The caller checked
 * `banking.edit` and the posted-change gate (D5). The period lock does not apply: the books do not change.
 */
export async function putVoucherSettlements(ctx: BankingCtx, voucherId: string, body: PutVoucherSettlementsBody, opts: OwnedMatch = {}): Promise<VoucherSettlementDetail> {
  const v = await loadVoucher(ctx, voucherId, true);
  const line = await settleableLineOf(ctx, v, opts);

  const old = await repo.listLive(ctx.client, ctx.companyId, voucherId);
  await lockTargets(ctx, [...old, ...body.allocations]);
  // Locks first, then the live set is read again: a concurrent writer finished before we got here.
  const live = await repo.listLive(ctx.client, ctx.companyId, voucherId);
  if (tokenOf(live) !== body.token) throw new AppError('BANKING_SETTLEMENT_CHANGED');

  // Duplicate targets and bad amounts are the validator's errors, with the caller's line numbers.
  const seen = new Set<string>();
  let total = ZERO;
  body.allocations.forEach((a, i) => {
    const amount = new Decimal(a.amount);
    if (!amount.gt(0)) throw new AppError('BANKING_ALLOCATION_TARGET_INVALID', { lineNo: i + 1, reason: 'amount_invalid' });
    const key = keyOf(a.targetType, a.targetId);
    if (seen.has(key)) throw new AppError('BANKING_ALLOCATION_TARGET_INVALID', { lineNo: i + 1, reason: 'duplicate' });
    seen.add(key);
    total = total.plus(amount);
  });
  // D3: the whole new set must fit in the party line's amount.
  if (total.gt(line.amount)) {
    throw new AppError('BANKING_SETTLEMENT_EXCEEDS_UNSETTLED', { unsettled: money(line.amount), requested: money(total) });
  }

  const liveByKey = new Map(live.map((r) => [keyOf(r.targetType, r.targetId), r]));
  const wanted = body.allocations.map((a, i) => ({ ...a, amount: money(a.amount), lineNo: i + 1 }));
  const kept = new Set<string>();
  const toAdd: Array<(typeof wanted)[number]> = [];
  for (const w of wanted) {
    const existing = liveByKey.get(keyOf(w.targetType, w.targetId));
    if (existing && new Decimal(existing.amount).eq(w.amount)) kept.add(existing.id);
    else toAdd.push(w);
  }
  const toRelease = live.filter((r) => !kept.has(r.id));
  if (toRelease.length === 0 && toAdd.length === 0) return detailOf(ctx, v, line); // no-op: nothing written, nothing audited

  await repo.releaseSettlements(ctx.client, ctx.companyId, toRelease.map((r) => r.id), 'reallocated', ctx.actor.userId);

  let inserted: Array<{ targetType: AllocationTargetType; targetId: string; amount: string; effect: AllocationEffect; targetNumber: string }> = [];
  if (toAdd.length > 0) {
    const inputs: AllocationInput[] = toAdd.map((w) => ({ targetType: w.targetType, targetId: w.targetId, amount: w.amount }));
    try {
      // Balances are recomputed without the released rows; the unchanged rows stay counted, as they should.
      const validated = await validateAllocations(
        ctx,
        { docType: docTypeOfSide(line.side), partyId: line.partyId, amount: line.amount },
        inputs,
        { mode: 'post' },
      );
      inserted = validated.rows.map((r) => ({ targetType: r.targetType, targetId: r.targetId, amount: r.amount, effect: r.effect, targetNumber: r.targetNumber }));
    } catch (err) {
      // The validator numbered the lines of the changed subset; the caller sees their own line numbers.
      if (err instanceof AppError && err.params && typeof err.params.lineNo === 'number') {
        const original = toAdd[err.params.lineNo - 1]?.lineNo;
        if (original !== undefined) {
          throw new AppError(err.reason as 'BANKING_ALLOCATION_TARGET_INVALID', { ...err.params, lineNo: original } as never);
        }
      }
      throw err;
    }
    await repo.insertSettlements(
      ctx.client,
      ctx.companyId,
      { id: voucherId, partyId: line.partyId, side: line.side, lineNo: line.lineNo },
      inserted,
      ctx.actor.userId,
    );
  }

  const after = await repo.listLive(ctx.client, ctx.companyId, voucherId);
  const sum = (rows: ReadonlyArray<{ amount: string }>) => rows.reduce((s, r) => s.plus(r.amount), ZERO);
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.BANKING_VOUCHER_SETTLEMENTS_CHANGED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'voucher',
      entityId: voucherId,
      summary: {
        voucherId,
        number: v.number,
        partyId: line.partyId,
        before: { total: money(sum(live)), targets: live.length },
        after: { total: money(sum(after)), targets: after.length },
        targetCount: after.length,
        released: toRelease.length,
        added: inserted.length,
      },
    },
    { userId: ctx.actor.userId, ...(ctx.actor.ip ? { ip: ctx.actor.ip } : {}), ...(ctx.actor.requestId ? { requestId: ctx.actor.requestId } : {}) },
  );
  return detailOf(ctx, v, line);
}
