import {
  STATEMENT_POST_MAX,
  type PostPreview,
  type PostPreviewBody,
  type PostResult,
  type PostSelection,
  type PostTxnsBody,
  type StatementPostSkipReason,
  type StatementTxnFilter,
  type TxnSelection,
  type UnpostResult,
  type UnpostTxnsBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import { createHash, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';

import * as postingRepo from './statement.posting.repository.js';
import { checkDateRange } from './statement.review.service.js';
import type { Actor } from './statement.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { AdmissionVia } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { STATEMENT_LOW_CONFIDENCE } from '../../config/constants.js';
import * as accountingService from '../accounting/accounting.service.js';
import type { AccountingCtx } from '../accounting/accounting.types.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as reviewService from '../review/review.service.js';

/**
 * Statement posting (T-0803): assigned rows become payment and receipt
 * vouchers, one voucher per row, through the single posting path
 * (`accountingService.postVoucher`). Every function runs in the REQUEST's
 * transaction and never begins or commits, so an engine failure on row N rolls
 * back rows 1..N-1, the series counters and the batch record together (D2).
 */

/** The `source.type` the accounting registry maps to this module (D4). */
export const STATEMENT_VOUCHER_SOURCE = 'statement_txn';
export const STATEMENT_MODULE = 'statement';

/**
 * T-0803 D9 / T-1002 D8 (Q-REV-14 A): the practice posts statement rows
 * directly; the client only uploads. While the company's effective policy for
 * the gate type `statement_batch` is `practice` with an active managing
 * engagement, only a caller admitted via that firm may preview, post or unpost
 * (anyone else gets `REVIEW_PRACTICE_CONTROLLED`). Under internal or none the
 * route's own `accounting.*` key decides, unchanged. Every entry point calls it
 * first. Uploading, assigning and settling are not gated.
 */
export async function assertStatementPostingAllowed(client: PoolClient, companyId: string, via: AdmissionVia | null): Promise<void> {
  await reviewService.assertPracticeControlled({ client, companyId, via }, 'statement_batch');
}

const ZERO = new Decimal(0);

/**
 * T-1607 D8: a guard another module registers to veto rows from posting. It receives the not-yet-posted candidate
 * ids and returns the ids that must be skipped with the reason `reconciled` (banking registers one returning the
 * lines already in a live reconciliation match). Runs in the request transaction.
 */
export type TxnPostingGuard = (client: PoolClient, companyId: string, txnIds: string[]) => Promise<Set<string>>;
const txnPostingGuards: TxnPostingGuard[] = [];

export function registerTxnPostingGuard(guard: TxnPostingGuard): void {
  txnPostingGuards.push(guard);
}

async function guardedTxnIds(client: PoolClient, companyId: string, rows: postingRepo.PostingCandidate[]): Promise<Set<string>> {
  const ids = rows.filter((r) => r.voucherId === null && !r.isDuplicate).map((r) => r.id);
  const out = new Set<string>();
  if (ids.length === 0) return out;
  for (const guard of txnPostingGuards) for (const id of await guard(client, companyId, ids)) out.add(id);
  return out;
}

const SKIP_ORDER: StatementPostSkipReason[] = [
  'already_posted',
  'duplicate',
  'reconciled',
  'unassigned',
  'party_unlinked',
  'ledger_inactive',
  'ledger_not_allowed',
  'bank_ledger_missing',
  'same_ledger',
  'before_books_start',
  'period_locked',
  'flagged_excluded',
];

// ------------------------------------------------------------- selection

type Mode = 'post' | 'unpost';

/**
 * Resolves a selection to rows (locked when `lock`). Ids mode: a missing,
 * foreign or invisible id is counted as not found (never a 500, never a leak).
 * Filter mode: the matching set must equal `expectedCount`, and may not exceed
 * the per-request cap (D2). Unpost forces the filter to posted rows.
 */
async function resolve(
  client: PoolClient,
  companyId: string,
  selection: PostSelection | TxnSelection,
  mode: Mode,
  lock: boolean,
): Promise<postingRepo.PostingCandidate[]> {
  let target: postingRepo.CandidateSelection;
  let expected: number;
  if (selection.mode === 'ids') {
    const ids = [...new Set(selection.ids)];
    target = { mode: 'ids', ids };
    expected = ids.length;
  } else {
    checkDateRange(selection.filter, 'filter.');
    const filter: StatementTxnFilter =
      mode === 'unpost' ? { ...selection.filter, assignment: 'assigned', posting: 'posted' } : selection.filter;
    target = { mode: 'filter', filter, limit: STATEMENT_POST_MAX + 1 };
    expected = selection.expectedCount;
  }

  // Lock order: statement parties (SHARE) before the rows, the same order "assign" takes (party, then rows).
  if (lock && mode === 'post') {
    await postingRepo.lockPartiesShared(client, companyId, await postingRepo.peekPartyIds(client, companyId, target));
  }
  const rows = await postingRepo.selectCandidates(client, companyId, target, lock);

  if (rows.length > STATEMENT_POST_MAX) throw new AppError('STATEMENT_POST_TOO_MANY', { max: STATEMENT_POST_MAX });
  if (rows.length !== expected) {
    throw new AppError('STATEMENT_SELECTION_CHANGED', { expected, found: rows.length });
  }
  if (lock && mode === 'post') {
    // A concurrent assign may have moved a row to a party we did not lock; lock it now (id order within this step).
    await postingRepo.lockPartiesShared(
      client,
      companyId,
      [...new Set(rows.map((r) => r.assignedPartyId).filter((id): id is string => id !== null))].sort(),
    );
  }
  return rows;
}

// ------------------------------------------------------------ eligibility

interface Classified {
  eligible: postingRepo.PostingCandidate[];
  skipped: Map<StatementPostSkipReason, number>;
  flaggedCount: number;
  ledgers: Map<string, ResolvedLedgers>;
}

/** What one eligible row posts against (T-0804 D3): the counter ledger is the party's control ledger or its settle-to ledger. */
interface ResolvedLedgers {
  counterLedgerId: string;
  bankLedgerId: string;
  /** `contra` when the counter ledger is itself cash or bank, otherwise payment (debit row) or receipt (credit row). */
  voucherType: 'payment' | 'receipt' | 'contra';
}

function isFlagged(row: postingRepo.PostingCandidate): boolean {
  return row.balanceMismatch || new Decimal(row.confidence).lt(STATEMENT_LOW_CONFIDENCE);
}

async function classify(
  client: PoolClient,
  ctx: AccountingCtx,
  rows: postingRepo.PostingCandidate[],
  includeFlagged: boolean,
): Promise<Classified> {
  const settings = await accountingService.getSettings(ctx);
  const partyTargets = new Map(
    (
      await mastersService.getPartyPostingTargets(
        client,
        ctx.companyId,
        [...new Set(rows.map((r) => r.mastersPartyId).filter((id): id is string => id !== null))],
      )
    ).map((t) => [t.id, t]),
  );
  const settleLedgers = new Map(
    (
      await mastersService.getPostingLedgers(
        client,
        ctx.companyId,
        [...new Set(rows.map((r) => r.settleLedgerId).filter((id): id is string => id !== null))],
      )
    ).map((l) => [l.id, l]),
  );
  const bankTargets = new Map(
    (await mastersService.getBankAccountPostingTargets(client, ctx.companyId, [...new Set(rows.map((r) => r.bankAccountId))])).map((t) => [
      t.id,
      t,
    ]),
  );

  const reconciledIds = await guardedTxnIds(client, ctx.companyId, rows);
  const eligible: postingRepo.PostingCandidate[] = [];
  const skipped = new Map<StatementPostSkipReason, number>();
  const ledgers: Classified['ledgers'] = new Map();
  let flaggedCount = 0;
  const skip = (reason: StatementPostSkipReason): void => {
    skipped.set(reason, (skipped.get(reason) ?? 0) + 1);
  };

  for (const row of rows) {
    if (row.voucherId !== null) {
      skip('already_posted');
      continue;
    }
    if (row.isDuplicate) {
      skip('duplicate');
      continue;
    }
    if (reconciledIds.has(row.id)) {
      skip('reconciled');
      continue;
    }
    if (row.assignedPartyId === null) {
      skip('unassigned');
      continue;
    }
    if (row.partyStatus !== 'active' || (row.mastersPartyId === null && row.settleLedgerId === null)) {
      skip('party_unlinked');
      continue;
    }
    // The counter ledger: a settle-to ledger (T-0804) or the Masters party's control ledger.
    let counterLedgerId: string;
    let counterIsCashOrBank = false;
    if (row.settleLedgerId !== null) {
      const settle = settleLedgers.get(row.settleLedgerId);
      if (!settle) {
        skip('party_unlinked');
        continue;
      }
      if (settle.status !== 'active' || settle.groupStatus !== 'active') {
        skip('ledger_inactive');
        continue;
      }
      // D2 again at post time: a ledger can be regrouped under Sundry Debtors/Creditors or Duties & Taxes after it was settled to.
      if (settle.isPartyControl || settle.inDutiesTaxes) {
        skip('ledger_not_allowed');
        continue;
      }
      counterLedgerId = settle.id;
      counterIsCashOrBank = settle.isCashOrBank;
    } else {
      const party = partyTargets.get(row.mastersPartyId as string);
      if (!party) {
        skip('party_unlinked');
        continue;
      }
      if (party.status !== 'active' || party.ledgerId === null || !party.ledgerActive) {
        skip('ledger_inactive');
        continue;
      }
      counterLedgerId = party.ledgerId;
    }
    const bank = bankTargets.get(row.bankAccountId);
    if (!bank || bank.status !== 'active' || bank.ledgerId === null || !bank.ledgerActive) {
      skip('bank_ledger_missing');
      continue;
    }
    if (bank.ledgerId === counterLedgerId) {
      skip('same_ledger');
      continue;
    }
    if (row.txnDate < settings.booksStartDate) {
      skip('before_books_start');
      continue;
    }
    if (settings.lockedThrough !== null && row.txnDate <= settings.lockedThrough) {
      skip('period_locked');
      continue;
    }
    if (isFlagged(row)) {
      flaggedCount += 1;
      if (!includeFlagged) {
        skip('flagged_excluded');
        continue;
      }
    }
    eligible.push(row);
    ledgers.set(row.id, {
      counterLedgerId,
      bankLedgerId: bank.ledgerId,
      voucherType: counterIsCashOrBank ? 'contra' : row.debit !== null ? 'payment' : 'receipt',
    });
  }
  return { eligible, skipped, flaggedCount, ledgers };
}

function skippedOf(map: Map<StatementPostSkipReason, number>): PostPreview['skipped'] {
  const byReason = SKIP_ORDER.filter((reason) => (map.get(reason) ?? 0) > 0).map((reason) => ({ reason, count: map.get(reason) ?? 0 }));
  return { count: byReason.reduce((sum, r) => sum + r.count, 0), byReason };
}

interface Totals {
  count: number;
  debit: Decimal;
  credit: Decimal;
  payments: number;
  receipts: number;
  contras: number;
  paymentsTotal: Decimal;
  receiptsTotal: Decimal;
  contrasTotal: Decimal;
  dateFrom: string | null;
  dateTo: string | null;
}

function totalsOf(rows: postingRepo.PostingCandidate[], ledgers: Classified['ledgers']): Totals {
  const totals: Totals = {
    count: rows.length,
    debit: ZERO,
    credit: ZERO,
    payments: 0,
    receipts: 0,
    contras: 0,
    paymentsTotal: ZERO,
    receiptsTotal: ZERO,
    contrasTotal: ZERO,
    dateFrom: null,
    dateTo: null,
  };
  for (const row of rows) {
    const amount = new Decimal((row.debit ?? row.credit) as string);
    if (row.debit !== null) totals.debit = totals.debit.plus(row.debit);
    else if (row.credit !== null) totals.credit = totals.credit.plus(row.credit);
    const type = ledgers.get(row.id)?.voucherType ?? (row.debit !== null ? 'payment' : 'receipt');
    if (type === 'contra') {
      totals.contras += 1;
      totals.contrasTotal = totals.contrasTotal.plus(amount);
    } else if (type === 'payment') {
      totals.payments += 1;
      totals.paymentsTotal = totals.paymentsTotal.plus(amount);
    } else {
      totals.receipts += 1;
      totals.receiptsTotal = totals.receiptsTotal.plus(amount);
    }
    if (totals.dateFrom === null || row.txnDate < totals.dateFrom) totals.dateFrom = row.txnDate;
    if (totals.dateTo === null || row.txnDate > totals.dateTo) totals.dateTo = row.txnDate;
  }
  return totals;
}

/**
 * D1 amendment: a hash of exactly what would post and where. Count and totals
 * alone cannot see a row re-assigned to another party, or a party re-linked to
 * another Masters party. Rows sorted by id; computed here, opaque to clients.
 */
function selectionTokenOf(rows: postingRepo.PostingCandidate[], ledgers: Classified['ledgers']): string {
  const hash = createHash('sha256');
  for (const row of [...rows].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    const l = ledgers.get(row.id);
    hash.update(
      JSON.stringify([
        row.id,
        row.assignedPartyId,
        // T-0804: the counter ledger covers a settle-to ledger, so re-settling a party between preview and post changes the token (§9.4).
        l?.counterLedgerId ?? null,
        l?.bankLedgerId ?? null,
        l?.voucherType ?? null,
        row.debit === null ? null : new Decimal(row.debit).toFixed(2),
        row.credit === null ? null : new Decimal(row.credit).toFixed(2),
        row.txnDate,
        row.side,
      ]) + '\n',
    );
  }
  return hash.digest('hex');
}

function ctxOf(client: PoolClient, companyId: string, actor: Actor): AccountingCtx {
  if (!actor.userId) throw new AppError('STATEMENT_CALLER_NOT_FOUND');
  return { client, companyId, actor: { userId: actor.userId, ...(actor.ip !== undefined ? { ip: actor.ip } : {}), ...(actor.requestId !== undefined ? { requestId: actor.requestId } : {}) } };
}

// ---------------------------------------------------------------- preview

export async function previewPost(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  body: PostPreviewBody,
  via: AdmissionVia | null,
): Promise<PostPreview> {
  await assertStatementPostingAllowed(client, companyId, via);
  const ctx = ctxOf(client, companyId, actor);
  const rows = await resolve(client, companyId, body.selection, 'post', false);
  const classified = await classify(client, ctx, rows, body.includeFlagged);
  const totals = totalsOf(classified.eligible, classified.ledgers);
  return {
    eligible: {
      count: totals.count,
      totalDebit: totals.debit.toFixed(2),
      totalCredit: totals.credit.toFixed(2),
      payments: { count: totals.payments, total: totals.paymentsTotal.toFixed(2) },
      receipts: { count: totals.receipts, total: totals.receiptsTotal.toFixed(2) },
      contras: { count: totals.contras, total: totals.contrasTotal.toFixed(2) },
      dateFrom: totals.dateFrom,
      dateTo: totals.dateTo,
      selectionToken: selectionTokenOf(classified.eligible, classified.ledgers),
    },
    flagged: { count: classified.flaggedCount, includedCount: body.includeFlagged ? classified.flaggedCount : 0 },
    skipped: skippedOf(classified.skipped),
  };
}

// ------------------------------------------------------------------- post

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** An engine failure on one row aborts the request with the row named; the wrapper keeps the engine reason's status and code. */
function rowFailed(error: unknown, txnId: string): never {
  if (error instanceof AppError) {
    throw new AppError('STATEMENT_POST_ROW_FAILED', { txnId, reason: error.reason }, { wraps: error, cause: error });
  }
  throw error;
}

function cut(value: string | null, max: number): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed.slice(0, max);
}

function postingOrder(a: postingRepo.PostingCandidate, b: postingRepo.PostingCandidate): number {
  if (a.txnDate !== b.txnDate) return a.txnDate < b.txnDate ? -1 : 1;
  if (a.uploadCreatedAt !== b.uploadCreatedAt) return a.uploadCreatedAt < b.uploadCreatedAt ? -1 : 1;
  if (a.seq !== b.seq) return a.seq - b.seq;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export async function postTxns(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  idempotencyKey: string,
  body: PostTxnsBody,
  via: AdmissionVia | null,
): Promise<PostResult> {
  await assertStatementPostingAllowed(client, companyId, via);
  if (body.confirmed !== true) throw new AppError('STATEMENT_POST_NOT_CONFIRMED');
  const ctx = ctxOf(client, companyId, actor);
  const userId = ctx.actor.userId;

  // D5a: serialise same-key requests so the second sees the first's committed batch.
  const requestHash = createHash('sha256').update(canonical(body)).digest('hex');
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`stmt-post-idem:${companyId}:${idempotencyKey}`]);
  const existing = await postingRepo.findBatchByKey(client, companyId, idempotencyKey);
  if (existing) {
    if (existing.requestHash !== requestHash) throw new AppError('ACCOUNTING_IDEMPOTENCY_MISMATCH');
    return existing.result as PostResult;
  }

  const rows = await resolve(client, companyId, body.selection, 'post', true);
  const classified = await classify(client, ctx, rows, body.includeFlagged);
  const eligible = [...classified.eligible].sort(postingOrder);
  if (eligible.length === 0) throw new AppError('STATEMENT_POST_NOTHING_ELIGIBLE');

  // D1: what posts is exactly what the user saw.
  const totals = totalsOf(eligible, classified.ledgers);
  const changed =
    totals.count !== body.expected.count
      ? 'count'
      : !totals.debit.eq(body.expected.totalDebit) || !totals.credit.eq(body.expected.totalCredit)
        ? 'totals'
        : selectionTokenOf(eligible, classified.ledgers) !== body.expected.selectionToken
          ? 'rows'
          : null;
  if (changed !== null) {
    throw new AppError('STATEMENT_SELECTION_CHANGED', { expected: body.expected.count, found: totals.count, changed });
  }

  const links: Array<{ txnId: string; voucherId: string }> = [];
  let firstNumber: string | null = null;
  let lastNumber: string | null = null;
  for (const row of eligible) {
    const ledgers = classified.ledgers.get(row.id);
    if (!ledgers) throw new Error(`No ledgers resolved for eligible statement row ${row.id}.`);
    const isPayment = row.debit !== null;
    const amount = new Decimal(isPayment ? (row.debit as string) : (row.credit as string)).toFixed(2);
    const zero = '0.00';
    // A debit row (money out): Dr counter ledger, Cr bank. A credit row (money in): Dr bank, Cr counter ledger.
    // The counter ledger is the party's control ledger, or the settle-to ledger (T-0804), which makes a contra when it is cash or bank.
    const lines = isPayment
      ? [
          { ledgerId: ledgers.counterLedgerId, debit: amount, credit: zero },
          { ledgerId: ledgers.bankLedgerId, debit: zero, credit: amount },
        ]
      : [
          { ledgerId: ledgers.bankLedgerId, debit: amount, credit: zero },
          { ledgerId: ledgers.counterLedgerId, debit: zero, credit: amount },
        ];
    try {
      const voucher = await accountingService.postVoucher(
        ctx,
        {
          type: ledgers.voucherType,
          date: row.txnDate,
          narration: cut(row.narration, 1000),
          reference: cut(row.reference, 100),
          lines,
          source: { module: STATEMENT_MODULE, type: STATEMENT_VOUCHER_SOURCE, id: row.id, groupId: row.assignedPartyId },
        },
        { approvedBy: userId, makerUserId: row.assignedBy ?? userId },
      );
      links.push({ txnId: row.id, voucherId: voucher.id });
      if (voucher.number !== null) {
        firstNumber ??= voucher.number;
        lastNumber = voucher.number;
      }
    } catch (error) {
      rowFailed(error, row.id);
    }
  }

  const batchId = randomUUID();
  const result: PostResult = {
    batchId,
    posted: {
      count: totals.count,
      totalDebit: totals.debit.toFixed(2),
      totalCredit: totals.credit.toFixed(2),
      // payments + receipts + contras = count; a settle-to cash or bank ledger posts as contra (T-0804 D3).
      payments: totals.payments,
      receipts: totals.receipts,
      contras: totals.contras,
      firstNumber,
      lastNumber,
    },
    skipped: skippedOf(classified.skipped),
  };
  await postingRepo.insertBatch(client, {
    id: batchId,
    companyId,
    key: idempotencyKey,
    requestHash,
    count: totals.count,
    totalDebit: result.posted.totalDebit,
    totalCredit: result.posted.totalCredit,
    result,
    userId,
  });
  const marked = await postingRepo.markPosted(client, companyId, links, batchId, userId);
  if (marked !== links.length) {
    // The rows are locked, so this cannot happen; if it does the whole request must fail, not half-post.
    throw new AppError('STATEMENT_SELECTION_CHANGED', { expected: links.length, found: marked });
  }

  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.STATEMENT_TXNS_POSTED,
      scopeType: 'company',
      scopeId: companyId,
      companyId,
      entityType: 'statement_post_batch',
      entityId: batchId,
      summary: { ...result.posted, includeFlagged: body.includeFlagged, skipped: result.skipped.count },
    },
    actor,
  );
  return result;
}

// ----------------------------------------------------------------- unpost

export async function unpostTxns(
  client: PoolClient,
  companyId: string,
  actor: Actor,
  body: UnpostTxnsBody,
  via: AdmissionVia | null,
): Promise<UnpostResult> {
  await assertStatementPostingAllowed(client, companyId, via);
  const ctx = ctxOf(client, companyId, actor);
  const rows = await resolve(client, companyId, body.selection, 'unpost', true);
  const posted = rows.filter((r) => r.voucherId !== null);
  if (posted.length !== rows.length) {
    // Ids mode names rows that were never posted (or were unposted meanwhile).
    throw new AppError('STATEMENT_SELECTION_CHANGED', { expected: rows.length, found: posted.length });
  }

  const refs = new Map(
    (
      await accountingService.getVoucherRefs(
        client,
        companyId,
        posted.map((r) => r.voucherId as string),
      )
    ).map((r) => [r.id, r]),
  );
  const ordered = [...posted].sort(postingOrder);
  for (const row of ordered) {
    const ref = refs.get(row.voucherId as string);
    if (!ref) throw new AppError('ACCOUNTING_VOUCHER_NOT_FOUND');
    try {
      await accountingService.voidVoucher(ctx, ref.id, { expectedVersion: ref.version, reason: body.reason, viaSourceModule: STATEMENT_MODULE });
    } catch (error) {
      rowFailed(error, row.id);
    }
  }
  const cleared = await postingRepo.markUnposted(
    client,
    companyId,
    ordered.map((r) => r.id),
  );
  if (cleared !== ordered.length) throw new AppError('STATEMENT_SELECTION_CHANGED', { expected: ordered.length, found: cleared });

  const totals = totalsOf(ordered, new Map());
  const first = ordered[0];
  if (first) {
    await recordOn(
      client,
      {
        action: AUDIT_ACTIONS.STATEMENT_TXNS_UNPOSTED,
        scopeType: 'company',
        scopeId: companyId,
        companyId,
        entityType: 'statement_txn',
        entityId: first.id,
        summary: {
          count: totals.count,
          totalDebit: totals.debit.toFixed(2),
          totalCredit: totals.credit.toFixed(2),
          reason: body.reason,
          firstTxnId: first.id,
        },
      },
      actor,
    );
  }
  return { count: totals.count, totalDebit: totals.debit.toFixed(2), totalCredit: totals.credit.toFixed(2) };
}
