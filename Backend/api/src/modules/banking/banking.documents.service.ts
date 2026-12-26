import {
  BANKING_SERIES_KEYS,
  BANKING_VOUCHER_SOURCE,
  narrationFor,
  type AllocationInput,
  type AllocationView,
  type BankingCounterpartyInput,
  type BankingDefaultsView,
  type BankingDocType,
  type BankingDocumentDetail,
  type BankingDocumentSummary,
  type BankingIssue,
  type BankingIssues,
  type BankingListQuery,
  type ContraBody,
  type ContraListQuery,
  type Paginated,
  type ReceiptPaymentBody,
  type SettlementStatus,
  type VoucherPreview,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { deriveChequeStatus } from './banking.cheques.status.js';
import * as repo from './banking.documents.repository.js';
import { buildBankingVoucher, instrumentLabel, instrumentRefOf } from './banking.posting.js';
import { matchDocumentToStatementLine } from './banking.reconciliation.hook.js';
import { staleChequeMatchIds } from './banking.reconciliation.stale.js';
import { getSettlements, lockTargets, validateAllocations, type ResolvedAllocation } from './banking.settlement.service.js';
import type { BankingCtx } from './banking.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { checkRequired } from '../../common/entry-rules.js';
import { AppError } from '../../common/errors.js';
import { env } from '../../config/env.js';
import * as accountingService from '../accounting/accounting.service.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as reviewService from '../review/review.service.js';
import * as settingsService from '../settings/settings.service.js';

/**
 * T-1603 D1: the receipts and payments core. Save (create and update, which resolve and snapshot), discard, list,
 * detail, validate, the row lock, the defaults, and post, void and reallocate (D4, D6, D7), which are the only
 * writers of a banking voucher and go through `accountingService.postVoucher` / `voidVoucher` (HANDOFF section 3.1).
 * Written for receipts and payments; T-1604 adds the contra rules (`prepareContra`, `validateContraHeader`, the contra
 * branches of the voucher, post and view code) to the same functions.
 *
 * Every function runs in the CALLER's transaction through `ctx.client` and never begins, commits or rolls back. A
 * failure part-way relies on the caller's rollback. The service takes no permission decisions: the controller does.
 */

export type DocType = 'receipt' | 'payment' | 'contra';
/** The two types that carry a counterparty and allocations. */
export type PaymentDocType = 'receipt' | 'payment';

const ZERO = new Decimal(0);
const NARRATION_MAX = 1000;
const RELEASED_LIMIT = 50;
const COUNTERPARTY_CAP = 1000;
const ISSUED_CHEQUE_INDEX = 'banking_documents_issued_cheque_key';

// ----------------------------------------------------------------- audit

type AuditStep = 'created' | 'updated' | 'posted' | 'discarded' | 'voided' | 'reallocated';
const AUDIT: Record<AuditStep, string> = {
  created: AUDIT_ACTIONS.BANKING_DOCUMENT_CREATED,
  updated: AUDIT_ACTIONS.BANKING_DOCUMENT_UPDATED,
  posted: AUDIT_ACTIONS.BANKING_DOCUMENT_POSTED,
  discarded: AUDIT_ACTIONS.BANKING_DOCUMENT_DISCARDED,
  voided: AUDIT_ACTIONS.BANKING_DOCUMENT_VOIDED,
  reallocated: AUDIT_ACTIONS.BANKING_DOCUMENT_REALLOCATED,
};

const actorOf = (ctx: BankingCtx) => ({
  userId: ctx.actor.userId,
  ...(ctx.actor.ip ? { ip: ctx.actor.ip } : {}),
  ...(ctx.actor.requestId ? { requestId: ctx.actor.requestId } : {}),
});

/** Summaries carry number, type, date, counterparty ids, amounts and the instrument: never narration or cheque text. */
export async function audit(
  ctx: BankingCtx,
  step: AuditStep,
  h: Pick<repo.HeaderRow, 'id' | 'docType' | 'number' | 'date' | 'counterpartyKind' | 'partyId' | 'counterpartyLedgerId' | 'amount' | 'instrument'> &
    Partial<Pick<repo.HeaderRow, 'cashBankLedgerId' | 'contraToLedgerId'>>,
  extra: Record<string, unknown> = {},
): Promise<void> {
  await recordOn(
    ctx.client,
    {
      action: AUDIT[step],
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'banking_document',
      entityId: h.id,
      summary: {
        docType: h.docType,
        number: h.number,
        date: h.date,
        counterpartyKind: h.counterpartyKind,
        partyId: h.partyId,
        counterpartyLedgerId: h.counterpartyLedgerId,
        amount: h.amount,
        instrument: h.instrument,
        // A contra has no counterparty: its two sides are the from (credited) and to (debited) ledgers (T-1604).
        ...(h.docType === 'contra' ? { fromLedgerId: h.cashBankLedgerId ?? null, toLedgerId: h.contraToLedgerId ?? null } : {}),
        ...extra,
      },
    },
    actorOf(ctx),
  );
}

// ------------------------------------------------------------- lock and checks

/** `FOR UPDATE` on the header; a missing document, or one of the other type, is not found. */
export async function lockDocument(ctx: BankingCtx, id: string, docType?: DocType): Promise<repo.HeaderRow> {
  const header = await repo.findHeader(ctx.client, ctx.companyId, id, true);
  if (!header || (docType && header.docType !== docType)) throw new AppError('BANKING_DOCUMENT_NOT_FOUND');
  return header;
}

export function assertState(header: repo.HeaderRow, allowed: repo.HeaderRow['status'], action: string, expectedVersion?: number): void {
  if (header.status !== allowed) throw new AppError('BANKING_STATE_INVALID', { status: header.status, action });
  if (expectedVersion !== undefined && header.version !== expectedVersion) throw new AppError('BANKING_VERSION_CONFLICT');
}

// ------------------------------------------------------------------ resolution (D2)

interface CashBank {
  id: string;
  name: string;
  kind: 'cash' | 'bank';
}

/** D2: active, in an active group, cash or bank. Anything else is `BANKING_CASH_BANK_LEDGER_INVALID`. */
async function resolveCashBank(ctx: BankingCtx, ledgerId: string): Promise<CashBank> {
  const found = (await mastersService.listCashBankLedgers(ctx.client, ctx.companyId)).find((l) => l.id === ledgerId);
  if (!found) throw new AppError('BANKING_CASH_BANK_LEDGER_INVALID');
  return found;
}

interface Counterparty {
  kind: 'party' | 'ledger';
  partyId: string | null;
  ledgerId: string | null;
  name: string;
}

const counterpartyInvalid = (reason: string) => new AppError('BANKING_COUNTERPARTY_INVALID', { reason });

/** D2: a party (active, any type) or a ledger that is none of cash/bank, party control, Duties & Taxes, or the bank ledger itself. */
export async function resolveCounterparty(ctx: BankingCtx, cp: BankingCounterpartyInput, cashBankLedgerId: string): Promise<Counterparty> {
  if (cp.kind === 'party') {
    let party;
    try {
      party = await mastersService.getParty(ctx.client, ctx.companyId, cp.partyId);
    } catch (err) {
      if (err instanceof AppError && err.reason === 'MASTERS_PARTY_NOT_FOUND') throw new AppError('BANKING_PARTY_INVALID');
      throw err;
    }
    if (party.status !== 'active') throw new AppError('BANKING_PARTY_INVALID');
    return { kind: 'party', partyId: party.id, ledgerId: null, name: party.name };
  }
  const [ledger] = await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [cp.ledgerId]);
  if (!ledger) throw counterpartyInvalid('not_found');
  if (ledger.status !== 'active' || ledger.groupStatus !== 'active') throw counterpartyInvalid('inactive');
  if (ledger.id === cashBankLedgerId) throw counterpartyInvalid('same_as_bank');
  if (ledger.isCashOrBank) throw counterpartyInvalid('cash_bank');
  if (ledger.isPartyControl) throw counterpartyInvalid('party_control');
  if (ledger.inDutiesTaxes) throw counterpartyInvalid('duties_taxes');
  return { kind: 'ledger', partyId: null, ledgerId: ledger.id, name: ledger.name };
}

/** D2: a cash ledger takes cash only; a cheque needs a bank ledger (implied: a cheque on a cash ledger is not cash). */
function assertInstrument(kind: 'cash' | 'bank', instrument: repo.HeaderRow['instrument']): void {
  if (kind === 'cash' && instrument !== 'cash') throw new AppError('BANKING_INSTRUMENT_INVALID', { reason: 'cash_ledger_needs_cash' });
}

// -------------------------------------------------------------------- prepare

export interface Prepared {
  header: repo.HeaderWrite;
  allocations: ResolvedAllocation[];
  warnings: BankingIssue[];
}

const trimmed = (v: string | undefined): string | null => (v && v.trim().length > 0 ? v.trim() : null);

/** D2: resolve, snapshot, check the allocations in save mode, and compute `allocated_total` and `on_account_amount`. */
export async function prepare(ctx: BankingCtx, docType: PaymentDocType, body: ReceiptPaymentBody, docId?: string): Promise<Prepared> {
  const cashBank = await resolveCashBank(ctx, body.cashBankLedgerId);
  const cp = await resolveCounterparty(ctx, body.counterparty, cashBank.id);
  assertInstrument(cashBank.kind, body.instrument);

  const amount = new Decimal(body.amount);
  let allocations: ResolvedAllocation[] = [];
  let warnings: BankingIssue[] = [];
  if (cp.kind === 'party' && (body.allocations?.length ?? 0) > 0) {
    const validated = await validateAllocations(ctx, { id: docId, docType, partyId: cp.partyId!, amount: amount.toFixed(2) }, body.allocations ?? [], { mode: 'save' });
    allocations = validated.rows;
    warnings = validated.warnings;
  }
  const allocated = allocations.reduce((s, a) => s.plus(a.amount), ZERO);

  const header: repo.HeaderWrite = {
    date: body.date,
    cashBankLedgerId: cashBank.id,
    contraToLedgerId: null,
    counterpartyKind: cp.kind,
    partyId: cp.partyId,
    counterpartyLedgerId: cp.ledgerId,
    counterpartyName: cp.name,
    amount: amount.toFixed(2),
    allocatedTotal: allocated.toFixed(2),
    onAccountAmount: amount.minus(allocated).toFixed(2),
    instrument: body.instrument,
    instrumentReference: trimmed(body.instrumentReference),
    chequeNumber: body.cheque?.number ?? null,
    chequeDate: body.cheque?.date ?? null,
    chequeBank: trimmed(body.cheque?.bank),
    reference: trimmed(body.reference),
    narration: narrationFor(await settingsService.getEntryRules(ctx.client, ctx.companyId, docType), body.narration, { party: cp.name, reference: body.instrumentReference || body.cheque?.number || body.reference, date: body.date }),
  };
  return { header, allocations, warnings };
}

// ------------------------------------------------------------ contra resolution (T-1604 D1)

const contraInvalid = (reason: 'same' | 'not_cash_bank' | 'inactive') => new AppError('BANKING_CONTRA_LEDGERS_INVALID', { reason });

interface ContraSides {
  from: CashBank;
  to: CashBank;
}

/** D1: both sides are active cash or bank ledgers, and they differ. `same` is reported before anything else. */
async function resolveContraLedgers(ctx: BankingCtx, fromLedgerId: string, toLedgerId: string): Promise<ContraSides> {
  if (fromLedgerId === toLedgerId) throw contraInvalid('same');
  const posting = await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [fromLedgerId, toLedgerId]);
  const active = await mastersService.listCashBankLedgers(ctx.client, ctx.companyId);
  const side = (id: string): CashBank => {
    const l = posting.find((p) => p.id === id);
    if (!l || !l.isCashOrBank) throw contraInvalid('not_cash_bank');
    if (l.status !== 'active' || l.groupStatus !== 'active') throw contraInvalid('inactive');
    const found = active.find((a) => a.id === id);
    if (!found) throw contraInvalid('inactive');
    return found;
  };
  return { from: side(fromLedgerId), to: side(toLedgerId) };
}

/** D1: an issued cheque needs a bank "from" ledger; the `cash` instrument needs a cash ledger on one side. */
function assertContraInstrument(sides: ContraSides, instrument: repo.HeaderRow['instrument']): void {
  if (instrument === 'cheque' && sides.from.kind === 'cash') throw new AppError('BANKING_INSTRUMENT_INVALID', { reason: 'cheque_on_cash' });
  if (instrument === 'cash' && sides.from.kind !== 'cash' && sides.to.kind !== 'cash') throw new AppError('BANKING_INSTRUMENT_INVALID', { reason: 'cash_needs_cash_ledger' });
}

/** D1: resolve both ledgers, check the instrument and the cheque dating, build the header. No counterparty, no allocations. */
export async function prepareContra(ctx: BankingCtx, body: ContraBody): Promise<repo.HeaderWrite> {
  const sides = await resolveContraLedgers(ctx, body.fromLedgerId, body.toLedgerId);
  assertContraInstrument(sides, body.instrument);
  return {
    date: body.date,
    cashBankLedgerId: sides.from.id,
    contraToLedgerId: sides.to.id,
    counterpartyKind: null,
    partyId: null,
    counterpartyLedgerId: null,
    counterpartyName: null,
    amount: new Decimal(body.amount).toFixed(2),
    allocatedTotal: '0.00',
    onAccountAmount: new Decimal(body.amount).toFixed(2),
    instrument: body.instrument,
    instrumentReference: trimmed(body.instrumentReference),
    chequeNumber: body.cheque?.number ?? null,
    chequeDate: body.cheque?.date ?? null,
    chequeBank: trimmed(body.cheque?.bank),
    reference: trimmed(body.reference),
    narration: narrationFor(await settingsService.getEntryRules(ctx.client, ctx.companyId, 'contra'), body.narration, { reference: body.instrumentReference || body.cheque?.number || body.reference, date: body.date }),
  };
}

const toWrite = (a: ResolvedAllocation): repo.AllocationWrite => ({
  lineNo: a.lineNo,
  targetType: a.targetType,
  targetId: a.targetId,
  targetNumber: a.targetNumber,
  targetDate: a.targetDate,
  effect: a.effect,
  amount: a.amount,
});

// ---------------------------------------------------------------------- writes

export interface CreateOptions {
  idempotency?: { key: string; hash: string } | undefined;
  origin?: 'banking' | 'sales' | 'statement' | undefined;
  /** T-1607 D9: the statement line a receipt or payment is created from (posting reconciles it with that line). */
  statementTxnId?: string | undefined;
}

/**
 * Creates a draft. `idempotency` makes the call replay-safe: the same key and body returns the earlier document
 * (`replayed: true`), the same key with other content is `BANKING_IDEMPOTENCY_MISMATCH` (D10).
 */
/** D10: the earlier document of the same idempotency key (same content), none, or `BANKING_IDEMPOTENCY_MISMATCH`. Takes the key lock. */
async function idempotentReplay(ctx: BankingCtx, docType: BankingDocType, opts: CreateOptions): Promise<{ id: string; replayed: true } | undefined> {
  if (!opts.idempotency) return undefined;
  await repo.lockIdempotencyKey(ctx.client, ctx.companyId, opts.idempotency.key);
  const earlier = await repo.findByIdempotencyKey(ctx.client, ctx.companyId, opts.idempotency.key);
  if (!earlier) return undefined;
  // T-4206 D1: a key is one request for one document type; another type is a mismatch, never a 404 on replay.
  if (earlier.docType !== docType || earlier.idempotencyHash !== opts.idempotency.hash) throw new AppError('BANKING_IDEMPOTENCY_MISMATCH');
  return { id: earlier.id, replayed: true };
}

export async function createDraft(ctx: BankingCtx, docType: PaymentDocType, body: ReceiptPaymentBody, opts: CreateOptions = {}): Promise<{ id: string; replayed: boolean }> {
  const replay = await idempotentReplay(ctx, docType, opts);
  if (replay) return replay;
  const { header, allocations } = await prepare(ctx, docType, body);
  const id = await repo.insertHeader(ctx.client, ctx.companyId, docType, header, {
    createdBy: ctx.actor.userId,
    origin: opts.origin ?? 'banking',
    ...(opts.statementTxnId ? { statementTxnId: opts.statementTxnId } : {}),
    ...(opts.idempotency ? { idempotencyKey: opts.idempotency.key, idempotencyHash: opts.idempotency.hash } : {}),
  });
  await repo.insertAllocations(ctx.client, ctx.companyId, id, allocations.map(toWrite), ctx.actor.userId);
  await audit(
    ctx,
    'created',
    { id, docType, number: null, date: header.date, counterpartyKind: header.counterpartyKind, partyId: header.partyId, counterpartyLedgerId: header.counterpartyLedgerId, amount: header.amount, instrument: header.instrument },
    { allocationCount: allocations.length, onAccountAmount: header.onAccountAmount },
  );
  return { id, replayed: false };
}

/** Replaces the whole draft (D1). Only a draft, and only at the version the caller saw. Old live allocation rows are released `reallocated`. */
export async function updateDraft(ctx: BankingCtx, docType: PaymentDocType, id: string, body: ReceiptPaymentBody, expectedVersion: number): Promise<void> {
  const current = await lockDocument(ctx, id, docType);
  assertState(current, 'draft', 'edited', expectedVersion);
  const { header, allocations } = await prepare(ctx, docType, body, id);
  await repo.releaseLiveAllocations(ctx.client, ctx.companyId, id, 'reallocated', ctx.actor.userId);
  await repo.insertAllocations(ctx.client, ctx.companyId, id, allocations.map(toWrite), ctx.actor.userId);
  await repo.updateDraftHeader(ctx.client, ctx.companyId, id, header, ctx.actor.userId);
  await audit(
    ctx,
    'updated',
    { id, docType, number: current.number, date: header.date, counterpartyKind: header.counterpartyKind, partyId: header.partyId, counterpartyLedgerId: header.counterpartyLedgerId, amount: header.amount, instrument: header.instrument },
    { previousDate: current.date, allocationCount: allocations.length, onAccountAmount: header.onAccountAmount },
  );
}

/** T-1604: creates a contra draft; same idempotency rule as `createDraft`. */
export async function createContraDraft(ctx: BankingCtx, body: ContraBody, opts: CreateOptions = {}): Promise<{ id: string; replayed: boolean }> {
  const replay = await idempotentReplay(ctx, 'contra', opts);
  if (replay) return replay;
  const header = await prepareContra(ctx, body);
  const id = await repo.insertHeader(ctx.client, ctx.companyId, 'contra', header, {
    createdBy: ctx.actor.userId,
    origin: opts.origin ?? 'banking',
    ...(opts.idempotency ? { idempotencyKey: opts.idempotency.key, idempotencyHash: opts.idempotency.hash } : {}),
  });
  await audit(ctx, 'created', { id, docType: 'contra', number: null, ...auditFields(header) });
  return { id, replayed: false };
}

/** T-1604: replaces the whole contra draft at the version the caller saw. */
export async function updateContraDraft(ctx: BankingCtx, id: string, body: ContraBody, expectedVersion: number): Promise<void> {
  const current = await lockDocument(ctx, id, 'contra');
  assertState(current, 'draft', 'edited', expectedVersion);
  const header = await prepareContra(ctx, body);
  await repo.updateDraftHeader(ctx.client, ctx.companyId, id, header, ctx.actor.userId);
  await audit(ctx, 'updated', { id, docType: 'contra', number: current.number, ...auditFields(header) }, { previousDate: current.date });
}

/** The audit head of a contra header write (no counterparty; the two sides ride in the summary). */
const auditFields = (h: repo.HeaderWrite) => ({
  date: h.date,
  counterpartyKind: null,
  partyId: null,
  counterpartyLedgerId: null,
  amount: h.amount,
  instrument: h.instrument,
  cashBankLedgerId: h.cashBankLedgerId,
  contraToLedgerId: h.contraToLedgerId,
});

/** Discards a draft (drafts carry no number). Its live allocations are released `discarded`. A posted document is voided, never discarded. */
export async function discardDraft(ctx: BankingCtx, docType: DocType, id: string, expectedVersion: number): Promise<void> {
  const current = await lockDocument(ctx, id, docType);
  assertState(current, 'draft', 'discarded', expectedVersion);
  await repo.releaseLiveAllocations(ctx.client, ctx.companyId, id, 'discarded', ctx.actor.userId);
  await repo.markDiscarded(ctx.client, ctx.companyId, id, ctx.actor.userId);
  await audit(ctx, 'discarded', current);
}

// -------------------------------------------------------------------- validate (D3)

const toIssue = (err: AppError): BankingIssue => {
  const lineNo = typeof err.params?.lineNo === 'number' ? err.params.lineNo : undefined;
  return { code: err.reason, ...(err.params ? { params: err.params as Record<string, string | number> } : {}), ...(lineNo !== undefined ? { lineNo } : {}) };
};

const allocationInputOf = (rows: repo.AllocationRow[]): AllocationInput[] =>
  rows.map((r) => ({ targetType: r.targetType, targetId: r.targetId, amount: r.amount }));

/**
 * D3: the one validation (read-only apart from the target locks of `post` mode), reused by post, by the detail and
 * by the review adapter (T-1605). `mode: 'post'` runs the full date rules, the cheque dating, the allocations in
 * post mode; `draft` mode reports the allocation findings as warnings. Warnings never block.
 */
export async function validateHeader(ctx: BankingCtx, h: repo.HeaderRow, mode: 'draft' | 'post'): Promise<BankingIssues> {
  if (h.docType === 'contra') return validateContraHeader(ctx, h, mode);
  const blocking: BankingIssue[] = [];
  const warnings: BankingIssue[] = [];
  const guard = async (fn: () => Promise<void> | void): Promise<void> => {
    try {
      await fn();
    } catch (err) {
      if (err instanceof AppError) blocking.push(toIssue(err));
      else throw err;
    }
  };
  const today = await repo.today(ctx.client);
  const docType = h.docType as PaymentDocType;
  const party = h.counterpartyKind === 'party';

  let cashBank: CashBank | undefined;
  await guard(async () => {
    cashBank = await resolveCashBank(ctx, h.cashBankLedgerId);
  });
  if (cashBank) {
    const kind = cashBank.kind;
    await guard(() => assertInstrument(kind, h.instrument));
  }
  await guard(async () => {
    const cp: BankingCounterpartyInput = party ? { kind: 'party', partyId: h.partyId! } : { kind: 'ledger', ledgerId: h.counterpartyLedgerId! };
    await resolveCounterparty(ctx, cp, h.cashBankLedgerId);
    if (party && mode === 'post') await partyLedgerOf(ctx, h.partyId!);
  });

  if (mode === 'post') {
    await guard(async () => {
      await accountingService.assertDocumentDate(ctx, h.date, { dryRun: true });
    });
    if (h.chequeDate !== null && h.date < h.chequeDate) blocking.push({ code: 'BANKING_CHEQUE_POST_DATED', params: { chequeDate: h.chequeDate } });
  }

  if (party && h.partyId) {
    const live = await repo.listLiveAllocations(ctx.client, ctx.companyId, h.id);
    if (live.length > 0) {
      await guard(async () => {
        const res = await validateAllocations(ctx, { id: h.id, docType, partyId: h.partyId!, amount: h.amount }, allocationInputOf(live), {
          mode: mode === 'post' ? 'post' : 'save',
        });
        warnings.push(...res.warnings);
      });
    }
  }

  // Cheques: a received cheque entered twice (warning); an issued cheque leaf already used on this bank (blocking at post, D4).
  if (h.chequeNumber) {
    if (docType === 'receipt' && h.partyId) {
      for (const d of await repo.findReceivedChequeDuplicates(ctx.client, ctx.companyId, { partyId: h.partyId, chequeNumber: h.chequeNumber, chequeBank: h.chequeBank, excludeId: h.id })) {
        warnings.push({ code: 'BANKING_CHEQUE_DUPLICATE', params: { documentId: d.id, number: h.chequeNumber } });
      }
    }
    if (docType === 'payment') {
      const used = await repo.findIssuedChequeUsed(ctx.client, ctx.companyId, { cashBankLedgerId: h.cashBankLedgerId, chequeNumber: h.chequeNumber, excludeId: h.id });
      if (used) {
        const issue: BankingIssue = { code: 'BANKING_CHEQUE_NUMBER_USED', params: { documentId: used.id, number: h.chequeNumber } };
        (mode === 'post' ? blocking : warnings).push(issue);
      }
    }
  }

  // Income tax limits the cash one person may give in a day. A reminder only: the accountant decides.
  if (docType === 'receipt' && h.instrument === 'cash') {
    const others = h.partyId ? await repo.sumOtherCashReceipts(ctx.client, ctx.companyId, { partyId: h.partyId, date: h.date, excludeId: h.id }) : ZERO;
    const inCash = new Decimal(h.amount).plus(others);
    if (inCash.gte(env.CASH_RECEIPT_WARNING_AMOUNT)) warnings.push({ code: 'BANKING_CASH_RECEIPT_LARGE', params: { amount: inCash.toFixed(2) } });
  }

  // Advances and on-account amounts are flagged, never taxed here (Q-ACC-06 A, Q-BNK-04 B): they post, with a warning.
  if (party && new Decimal(h.onAccountAmount).gt(ZERO)) {
    warnings.push({ code: docType === 'receipt' ? 'BANKING_ADVANCE_NO_GST' : 'BANKING_ON_ACCOUNT', params: { amount: h.onAccountAmount } });
  }
  checkRequired(await settingsService.getEntryRules(ctx.client, ctx.companyId, h.docType), { blocking, warnings }, { narration: h.narration, reference: h.instrumentReference ?? h.chequeNumber ?? h.reference });
  if (h.date > today) warnings.push({ code: 'DATE_IN_FUTURE', params: { date: h.date, today } });
  return { blocking, warnings };
}

/**
 * T-1604 D3: the contra validation. Both ledgers active cash or bank and different, the instrument rules, and in post
 * mode the date rules and the cheque dating; an issued cheque leaf already used on the "from" bank blocks at post and
 * warns on a draft. No party, allocation or advance findings. A future date is a warning.
 */
async function validateContraHeader(ctx: BankingCtx, h: repo.HeaderRow, mode: 'draft' | 'post'): Promise<BankingIssues> {
  const blocking: BankingIssue[] = [];
  const warnings: BankingIssue[] = [];
  const guard = async (fn: () => Promise<void> | void): Promise<void> => {
    try {
      await fn();
    } catch (err) {
      if (err instanceof AppError) blocking.push(toIssue(err));
      else throw err;
    }
  };
  const today = await repo.today(ctx.client);
  await guard(async () => {
    if (!h.contraToLedgerId) throw contraInvalid('not_cash_bank');
    assertContraInstrument(await resolveContraLedgers(ctx, h.cashBankLedgerId, h.contraToLedgerId), h.instrument);
  });
  if (mode === 'post') {
    await guard(async () => {
      await accountingService.assertDocumentDate(ctx, h.date, { dryRun: true });
    });
    if (h.chequeDate !== null && h.date < h.chequeDate) blocking.push({ code: 'BANKING_CHEQUE_POST_DATED', params: { chequeDate: h.chequeDate } });
  }
  if (h.chequeNumber) {
    const used = await repo.findIssuedChequeUsed(ctx.client, ctx.companyId, { cashBankLedgerId: h.cashBankLedgerId, chequeNumber: h.chequeNumber, excludeId: h.id });
    if (used) {
      const issue: BankingIssue = { code: 'BANKING_CHEQUE_NUMBER_USED', params: { documentId: used.id, number: h.chequeNumber } };
      (mode === 'post' ? blocking : warnings).push(issue);
    }
  }
  checkRequired(await settingsService.getEntryRules(ctx.client, ctx.companyId, h.docType), { blocking, warnings }, { narration: h.narration, reference: h.instrumentReference ?? h.chequeNumber ?? h.reference });
  if (h.date > today) warnings.push({ code: 'DATE_IN_FUTURE', params: { date: h.date, today } });
  return { blocking, warnings };
}

/** `validate(ctx, id)` (D1): read-only validation of a stored document; post mode by default (reused by T-1605). */
export async function validate(ctx: BankingCtx, id: string, mode: 'draft' | 'post' = 'post'): Promise<BankingIssues> {
  const header = await repo.findHeader(ctx.client, ctx.companyId, id);
  if (!header) throw new AppError('BANKING_DOCUMENT_NOT_FOUND');
  return validateHeader(ctx, header, mode);
}

/** Rethrows the first blocking issue as its typed error (post and submit refuse with the reason). */
export function throwFirstBlocking(issues: BankingIssues): void {
  const first = issues.blocking[0];
  if (!first) return;
  throw new AppError(first.code as never, (first.params ?? {}) as never);
}

// ------------------------------------------------------------- voucher preview (D5, D9)

async function partyLedgerOf(ctx: BankingCtx, partyId: string): Promise<string> {
  const [target] = await mastersService.getPartyPostingTargets(ctx.client, ctx.companyId, [partyId]);
  if (!target || target.status !== 'active' || !target.ledgerId || !target.ledgerActive) throw new AppError('BANKING_PARTY_INVALID');
  return target.ledgerId;
}

export async function counterpartyLedgerOf(ctx: BankingCtx, h: repo.HeaderRow): Promise<string> {
  if (h.docType === 'contra') {
    if (!h.contraToLedgerId) throw contraInvalid('not_cash_bank');
    return h.contraToLedgerId; // the debited "to" side
  }
  if (h.counterpartyKind === 'party') return partyLedgerOf(ctx, h.partyId!);
  if (!h.counterpartyLedgerId) throw counterpartyInvalid('not_found');
  return h.counterpartyLedgerId;
}

function voucherFor(h: repo.HeaderRow, ledgers: { cashBank: string; counterparty: string }) {
  return buildBankingVoucher(
    { docType: h.docType, date: h.date, amount: h.amount, instrument: h.instrument, instrumentReference: h.instrumentReference, chequeNumber: h.chequeNumber },
    ledgers,
  );
}

/** `buildVoucherPreview` (D1): what posting will write, without writing; null when it cannot be built. */
export async function buildVoucherPreview(ctx: BankingCtx, h: repo.HeaderRow): Promise<VoucherPreview | null> {
  try {
    const voucher = voucherFor(h, { cashBank: h.cashBankLedgerId, counterparty: await counterpartyLedgerOf(ctx, h) });
    const info = new Map((await mastersService.listReportLedgers(ctx.client, ctx.companyId, voucher.lines.map((l) => l.ledgerId))).map((l) => [l.id, l]));
    const totalDebit = voucher.lines.reduce((s, l) => s.plus(l.debit), ZERO);
    const totalCredit = voucher.lines.reduce((s, l) => s.plus(l.credit), ZERO);
    return {
      type: voucher.type,
      date: voucher.date,
      narration: generatedNarration(h),
      lines: voucher.lines.map((l) => ({
        ledgerId: l.ledgerId,
        ledgerName: info.get(l.ledgerId)?.name ?? '',
        groupName: info.get(l.ledgerId)?.groupName ?? '',
        debit: l.debit,
        credit: l.credit,
        narration: l.narration ?? null,
      })),
      totalDebit: totalDebit.toFixed(2),
      totalCredit: totalCredit.toFixed(2),
      balanced: totalDebit.eq(totalCredit),
    };
  } catch (err) {
    if (err instanceof AppError) return null; // a preview that cannot be built is simply absent
    throw err;
  }
}

/** The document narration, or a generated one: `Receipt from <name> by cheque 123456`, cut to the limit (D4). */
function generatedNarration(h: Pick<repo.HeaderRow, 'docType' | 'narration' | 'counterpartyName' | 'instrument' | 'chequeNumber' | 'instrumentReference'>): string {
  if (h.narration) return h.narration.slice(0, NARRATION_MAX);
  const ref = instrumentRefOf(h);
  if (h.docType === 'contra') return `Contra by ${instrumentLabel(h.instrument).toLowerCase()}${ref ? ` ${ref}` : ''}`.slice(0, NARRATION_MAX);
  const how = h.instrument === 'cheque' ? `by cheque${ref ? ` ${ref}` : ''}` : `by ${instrumentLabel(h.instrument).toLowerCase()}${ref ? ` ${ref}` : ''}`;
  const lead = h.docType === 'receipt' ? 'Receipt from' : 'Payment to';
  return `${lead} ${h.counterpartyName ?? ''} ${how}`.replace(/\s+/g, ' ').trim().slice(0, NARRATION_MAX);
}

// ------------------------------------------------------------------------ views

async function summaries(ctx: BankingCtx, headers: repo.HeaderRow[], docType: DocType, cleared: ReadonlySet<string> = new Set()): Promise<BankingDocumentSummary[]> {
  const names = await repo.listUserNames(ctx.client, headers.map((h) => h.createdBy));
  const heads = await reviewService.getReviewHeads(ctx.client, ctx.companyId, docType, headers.map((h) => h.id));
  const ledgers = new Map((await mastersService.listReportLedgers(ctx.client, ctx.companyId, [...new Set(headers.map((h) => h.cashBankLedgerId))])).map((l) => [l.id, l.name]));
  const today = await repo.today(ctx.client);
  // D2: a cheque is "cleared" when a live reconciliation match covers its voucher (one batched read, never per row).
  const chequeIds = headers.filter((h) => h.chequeNumber && h.status === 'posted').map((h) => h.id);
  // A stale match (T-1607 D6) never counts as cleared.
  const clearedIds = new Set([...cleared, ...(chequeIds.length > 0 ? await repo.listClearedDocumentIds(ctx.client, ctx.companyId, chequeIds, await staleChequeMatchIds(ctx)) : [])]);
  return headers.map((h) => ({
    id: h.id,
    docType: h.docType,
    number: h.number,
    date: h.date,
    status: h.status,
    origin: h.origin,
    cashBankLedger: { id: h.cashBankLedgerId, name: ledgers.get(h.cashBankLedgerId) ?? '' },
    counterparty: h.counterpartyKind
      ? { kind: h.counterpartyKind, id: (h.counterpartyKind === 'party' ? h.partyId : h.counterpartyLedgerId) ?? '', name: h.counterpartyName ?? '' }
      : null,
    amount: h.amount,
    allocatedTotal: h.allocatedTotal,
    // The table check forces on_account = amount on a contra (no allocations); a contra has nothing on account.
    onAccountAmount: h.docType === 'contra' ? '0.00' : h.onAccountAmount,
    advanceFlag: h.docType === 'receipt' && h.counterpartyKind === 'party' && new Decimal(h.onAccountAmount).gt(ZERO) && (h.status === 'draft' || h.status === 'posted'),
    instrument: h.instrument,
    instrumentReference: h.instrumentReference,
    cheque: h.chequeNumber && h.chequeDate ? { number: h.chequeNumber, date: h.chequeDate, bank: h.chequeBank, registerStatus: deriveChequeStatus(h, today, clearedIds.has(h.id)) } : null,
    createdBy: { id: h.createdBy, name: names.get(h.createdBy) ?? '' },
    createdAt: h.createdAt,
    postedAt: h.postedAt,
    review: heads.get(h.id) ?? null,
  }));
}

export async function list(ctx: BankingCtx, docType: PaymentDocType, query: BankingListQuery, scope?: { onlyIds?: string[]; createdBy?: string; origin?: 'banking' | 'sales' | 'statement' }): Promise<Paginated<BankingDocumentSummary>> {
  const reviewIds = query.reviewState ? await reviewService.getDocumentIdsByState(ctx.client, ctx.companyId, docType, query.reviewState) : undefined;
  const { rows, total } = await repo.listHeaders(ctx.client, ctx.companyId, {
    docType,
    status: query.status,
    partyId: query.partyId,
    counterpartyLedgerId: query.counterpartyLedgerId,
    cashBankLedgerId: query.cashBankLedgerId,
    instrument: query.instrument,
    origin: scope?.origin ?? query.origin,
    createdBy: scope?.createdBy,
    onAccount: query.onAccount,
    from: query.from,
    to: query.to,
    search: query.search,
    onlyIds: reviewIds ?? scope?.onlyIds,
    sort: query.sort,
    order: query.order,
    page: query.page,
    pageSize: query.pageSize,
  });
  return { data: await summaries(ctx, rows, docType), page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) };
}

/** T-1604 #1: the contra list; `ledgerId` matches either side. */
export async function listContras(ctx: BankingCtx, query: ContraListQuery): Promise<Paginated<BankingDocumentSummary>> {
  const reviewIds = query.reviewState ? await reviewService.getDocumentIdsByState(ctx.client, ctx.companyId, 'contra', query.reviewState) : undefined;
  const { rows, total } = await repo.listHeaders(ctx.client, ctx.companyId, {
    docType: 'contra',
    status: query.status,
    eitherLedgerId: query.ledgerId,
    instrument: query.instrument,
    from: query.from,
    to: query.to,
    search: query.search,
    onlyIds: reviewIds,
    sort: query.sort,
    order: query.order,
    page: query.page,
    pageSize: query.pageSize,
  });
  return { data: await summaries(ctx, rows, 'contra'), page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) };
}

const releasedViewOf = (r: repo.AllocationRow) => ({
  id: r.id,
  lineNo: r.lineNo,
  targetType: r.targetType,
  targetId: r.targetId,
  number: r.targetNumber,
  date: r.targetDate,
  effect: r.effect,
  amount: r.amount,
  releasedAt: r.releasedAt ?? '',
  releaseReason: r.releaseReason ?? ('reallocated' as const),
});

/**
 * The full detail (D9): `voucherPreview` only for a caller holding `banking.approve` and only while the document is
 * a draft; issues are computed for a draft only; released allocations for a posted document only.
 */
export async function getDetail(ctx: BankingCtx, id: string, docType?: DocType): Promise<BankingDocumentDetail> {
  const header = await repo.findHeader(ctx.client, ctx.companyId, id);
  if (!header || (docType && header.docType !== docType)) throw new AppError('BANKING_DOCUMENT_NOT_FOUND');
  const type = header.docType as DocType;

  const live = await repo.listLiveAllocations(ctx.client, ctx.companyId, id);
  const balances = new Map<string, { balance: string; status: SettlementStatus }>();
  for (const targetType of ['sales_invoice', 'purchase_bill', 'expense'] as const) {
    const ids = [...new Set(live.filter((a) => a.targetType === targetType).map((a) => a.targetId))];
    if (ids.length === 0) continue;
    for (const s of await getSettlements(ctx, targetType, ids)) balances.set(`${targetType}:${s.targetId}`, { balance: s.balance, status: s.status });
  }
  const allocations: AllocationView[] = live.map((a) => {
    const b = balances.get(`${a.targetType}:${a.targetId}`);
    return {
      id: a.id,
      lineNo: a.lineNo,
      targetType: a.targetType,
      targetId: a.targetId,
      number: a.targetNumber,
      date: a.targetDate,
      effect: a.effect,
      amount: a.amount,
      currentBalance: b?.balance ?? '0.00',
      status: b?.status ?? 'paid',
    };
  });
  const released = header.status === 'posted' || header.status === 'voided' || header.status === 'bounced' ? await repo.listReleasedAllocations(ctx.client, ctx.companyId, id, RELEASED_LIMIT) : [];

  const voucherRef = header.voucherId ? (await accountingService.getVoucherRefs(ctx.client, ctx.companyId, [header.voucherId]))[0] : undefined;
  const reconciled = header.voucherId ? await repo.findLiveMatchForVoucher(ctx.client, ctx.companyId, header.voucherId) : null;
  // D2: cheque.registerStatus comes only from the bank-account-filtered listClearedDocumentIds inside summaries(), same as the register.
  const [summary] = await summaries(ctx, [header], type);

  const issues: BankingIssues = header.status === 'draft' ? await validateHeader(ctx, header, 'draft') : { blocking: [], warnings: [] };
  const voucherPreview = ctx.permissions.has('banking.approve') && header.status === 'draft' ? await buildVoucherPreview(ctx, header) : null;

  let contraTo: BankingDocumentDetail['contraTo'] = null;
  if (header.contraToLedgerId) {
    const [l] = await mastersService.listReportLedgers(ctx.client, ctx.companyId, [header.contraToLedgerId]);
    contraTo = { id: header.contraToLedgerId, name: l?.name ?? '' };
  }
  let bounce: BankingDocumentDetail['bounce'] = null;
  if (header.bouncedOn && header.bounceVoucherId) {
    const [bv] = await accountingService.getVoucherRefs(ctx.client, ctx.companyId, [header.bounceVoucherId]);
    const [cl] = header.bounceChargesLedgerId ? await mastersService.listReportLedgers(ctx.client, ctx.companyId, [header.bounceChargesLedgerId]) : [];
    bounce = {
      on: header.bouncedOn,
      reason: header.bounceReason ?? '',
      charges: header.bounceCharges,
      chargesLedger: cl ? { id: cl.id, name: cl.name } : null,
      voucher: { id: header.bounceVoucherId, number: bv?.number ?? '' },
    };
  }

  return {
    ...summary!,
    version: header.version,
    reference: header.reference,
    narration: header.narration,
    allocations,
    releasedAllocations: released.map(releasedViewOf),
    issues,
    voucher: voucherRef && voucherRef.number ? { id: voucherRef.id, number: voucherRef.number, type: voucherRef.type } : null,
    voucherPreview,
    contraTo,
    bounce,
    statementTxnId: header.statementTxnId,
    reconciled,
    voidReason: header.voidReason,
  };
}

// ---------------------------------------------------------------- defaults (D8)

/** `GET /banking/defaults`: what the entry form needs in one call (a banking holder may lack `masters.view`). */
export async function getDefaults(ctx: BankingCtx): Promise<BankingDefaultsView> {
  const cashBank = await mastersService.listCashBankLedgers(ctx.client, ctx.companyId);
  const accounts = (await mastersService.listBankAccounts(ctx.client, ctx.companyId, { page: 1, pageSize: 200, status: 'active' } as never)).data;
  const byLedger = new Map(accounts.filter((a) => a.ledgerId).map((a) => [a.ledgerId!, a]));
  const cashBankLedgers = cashBank.map((l) => {
    const account = byLedger.get(l.id);
    return {
      id: l.id,
      name: l.name,
      kind: l.kind,
      bankAccount: account ? { id: account.id, name: account.name, accountNumberLast4: account.accountNumber.slice(-4) } : null,
    };
  });
  const banks = cashBankLedgers.filter((l) => l.kind === 'bank');
  const cash = cashBankLedgers.find((l) => l.kind === 'cash') ?? null;
  const preferred = banks.length === 1 ? banks[0]! : cash;

  const all = (await mastersService.listReportLedgers(ctx.client, ctx.companyId)).filter((l) => l.status === 'active');
  const flags = new Map((await mastersService.getPostingLedgers(ctx.client, ctx.companyId, all.map((l) => l.id))).map((l) => [l.id, l]));
  const counterpartyLedgers = all
    .filter((l) => {
      const f = flags.get(l.id);
      return !!f && f.groupStatus === 'active' && !f.isCashOrBank && !f.isPartyControl && !f.inDutiesTaxes;
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }))
    .slice(0, COUNTERPARTY_CAP)
    .map((l) => ({ id: l.id, name: l.name, group: { id: l.groupId, name: l.groupName } }));

  const ref = preferred ? { id: preferred.id, name: preferred.name } : null;
  return { cashBankLedgers, defaultReceiptLedger: ref, defaultPaymentLedger: ref, counterpartyLedgers };
}

// ------------------------------------------------------------------ post (D4)

/**
 * D4: post a draft, all in the request transaction: lock, state and version, validate (blocking refuses with its
 * reason), allocations re-validated in post mode under the target locks, the voucher through `postVoucher`, then the
 * document. The default series `voucher.<type>` numbers it (Q-BNK-02 A). Any failure rolls back everything, including
 * the number. The caller (controller) has already checked `banking.approve`, the direct-post gate and `confirmed`.
 */
export async function post(ctx: BankingCtx, docType: DocType, id: string, body: { expectedVersion: number }): Promise<{ warnings: BankingIssue[] }> {
  const header = await lockDocument(ctx, id, docType);
  assertState(header, 'draft', 'posted', body.expectedVersion);

  const issues = await validateHeader(ctx, header, 'post');
  throwFirstBlocking(issues);

  // A contra has no counterparty (D1); the two sides were checked by the validation above.
  let resolved: Counterparty | null = null;
  if (header.docType !== 'contra') {
    const cp: BankingCounterpartyInput = header.counterpartyKind === 'party' ? { kind: 'party', partyId: header.partyId! } : { kind: 'ledger', ledgerId: header.counterpartyLedgerId! };
    resolved = await resolveCounterparty(ctx, cp, header.cashBankLedgerId);
  }
  const built = voucherFor(header, { cashBank: header.cashBankLedgerId, counterparty: await counterpartyLedgerOf(ctx, header) });
  const reference = header.instrumentReference ?? header.chequeNumber ?? header.reference;
  const snapshotted = { ...header, counterpartyName: resolved?.name ?? header.counterpartyName };
  const voucher = await accountingService.postVoucher(
    ctx,
    {
      ...built,
      reference,
      referenceDate: header.chequeDate,
      narration: generatedNarration(snapshotted),
      source: { module: 'banking', type: BANKING_VOUCHER_SOURCE, id },
    },
    { makerUserId: header.createdBy, approvedBy: ctx.actor.userId },
  );
  if (!voucher.number) throw new Error(`banking document ${id}: the posted voucher has no number.`);

  // The partial unique index is the race guard for an issued cheque leaf: two concurrent posts both pass the check
  // above, the second fails here once the first commits. A savepoint lets us read the winner.
  await ctx.client.query('SAVEPOINT banking_post');
  try {
    await repo.markPosted(ctx.client, ctx.companyId, id, {
      number: voucher.number,
      seriesKey: BANKING_SERIES_KEYS[docType],
      financialYearId: voucher.financialYearId,
      voucherId: voucher.id,
      postedBy: ctx.actor.userId,
      approvedBy: ctx.actor.userId,
      counterpartyName: resolved?.name ?? null,
    });
    await ctx.client.query('RELEASE SAVEPOINT banking_post');
  } catch (err) {
    const e = err as { code?: string; constraint?: string };
    if (e.code === '23505' && e.constraint === ISSUED_CHEQUE_INDEX) {
      await ctx.client.query('ROLLBACK TO SAVEPOINT banking_post');
      const winner = header.chequeNumber
        ? await repo.findIssuedChequeUsed(ctx.client, ctx.companyId, { cashBankLedgerId: header.cashBankLedgerId, chequeNumber: header.chequeNumber, excludeId: id })
        : null;
      throw new AppError('BANKING_CHEQUE_NUMBER_USED', { documentId: winner?.id ?? '', number: header.chequeNumber ?? '' }, { cause: err });
    }
    throw err;
  }
  // T-1607 D9: a document created from a statement line reconciles with that line in the same transaction.
  if (header.statementTxnId) {
    await matchDocumentToStatementLine(ctx, { id, docType: header.docType, number: voucher.number, cashBankLedgerId: header.cashBankLedgerId, statementTxnId: header.statementTxnId }, voucher.id);
  }
  await audit(ctx, 'posted', { ...header, number: voucher.number }, { voucherNumber: voucher.number, onAccountAmount: header.onAccountAmount });
  return { warnings: issues.warnings };
}

// ------------------------------------------------------------------- void (D6)

/**
 * D6: void a posted document. The voucher is voided, the number stays, live allocations are released `voided`, the
 * invoices and bills it settled are open again. A bounced document is not voided; a document inside a live
 * reconciliation match is not voided (undo the match first). Voiding an issued cheque's payment is how a cheque is
 * cancelled. The caller checked `banking.delete` and the posted-change gate.
 */
export async function voidDocument(ctx: BankingCtx, docType: DocType, id: string, body: { expectedVersion: number; reason: string }): Promise<{ warnings: BankingIssue[] }> {
  const header = await lockDocument(ctx, id, docType);
  if (header.status === 'bounced') throw new AppError('BANKING_STATE_INVALID', { status: 'bounced', action: 'void' });
  assertState(header, 'posted', 'voided', body.expectedVersion);
  if (!header.voucherId) throw new Error(`banking document ${id} is posted without a voucher.`);

  const match = await repo.findLiveMatchForVoucher(ctx.client, ctx.companyId, header.voucherId);
  if (match) throw new AppError('BANKING_RECON_ALREADY_MATCHED', { id: match.matchId });

  const live = await repo.listLiveAllocations(ctx.client, ctx.companyId, id);
  await lockTargets(ctx, live);

  const [voucherRef] = await accountingService.getVoucherRefs(ctx.client, ctx.companyId, [header.voucherId]);
  if (!voucherRef) throw new Error(`voucher ${header.voucherId} of banking document ${id} is missing.`);
  await accountingService.voidVoucher(ctx, header.voucherId, { expectedVersion: voucherRef.version, reason: body.reason, viaSourceModule: 'banking' });
  await repo.releaseLiveAllocations(ctx.client, ctx.companyId, id, 'voided', ctx.actor.userId);
  await repo.markVoided(ctx.client, ctx.companyId, id, ctx.actor.userId, body.reason);
  // A review item (T-1605) exists only for a document that went through review.
  if (await reviewService.getReviewHead(ctx.client, ctx.companyId, docType, id)) {
    await reviewService.markVoided(ctx, docType, id, body.reason);
  }
  await audit(ctx, 'voided', header, { reason: body.reason, releasedAllocations: live.length });
  return { warnings: [] };
}

// --------------------------------------------------------------- reallocate (D7)

const allocationSummary = (rows: ReadonlyArray<{ targetType: string; targetId: string; amount: string; targetNumber?: string }>) =>
  rows.map((r) => ({ targetType: r.targetType, targetId: r.targetId, number: r.targetNumber ?? null, amount: r.amount }));

/**
 * D7: replace the allocations of a POSTED receipt or payment (party counterparty only). The old live rows are
 * released `reallocated`, the new set is validated in post mode (balances recomputed without the released rows) and
 * inserted, the totals are recomputed. The voucher is not touched: the party ledger line is the same. This is how an
 * advance is later adjusted against an invoice. The caller checked `banking.edit` and the posted-change gate.
 */
export async function reallocate(ctx: BankingCtx, docType: PaymentDocType, id: string, body: { expectedVersion: number; allocations: AllocationInput[] }): Promise<{ warnings: BankingIssue[] }> {
  const header = await lockDocument(ctx, id, docType);
  assertState(header, 'posted', 'reallocated', body.expectedVersion);
  if (header.counterpartyKind !== 'party' || !header.partyId) throw counterpartyInvalid('ledger_has_no_allocations');

  const old = await repo.listLiveAllocations(ctx.client, ctx.companyId, id);
  await lockTargets(ctx, [...old, ...body.allocations]);
  await repo.releaseLiveAllocations(ctx.client, ctx.companyId, id, 'reallocated', ctx.actor.userId);

  const validated = await validateAllocations(ctx, { id, docType, partyId: header.partyId, amount: header.amount }, body.allocations, { mode: 'post' });
  const allocated = validated.rows.reduce((s, a) => s.plus(a.amount), ZERO);
  const totals = { allocatedTotal: allocated.toFixed(2), onAccountAmount: new Decimal(header.amount).minus(allocated).toFixed(2) };

  await repo.insertAllocations(ctx.client, ctx.companyId, id, validated.rows.map(toWrite), ctx.actor.userId);
  await repo.updateTotals(ctx.client, ctx.companyId, id, totals, ctx.actor.userId);
  await audit(ctx, 'reallocated', header, {
    before: { allocatedTotal: header.allocatedTotal, onAccountAmount: header.onAccountAmount, allocations: allocationSummary(old) },
    after: { ...totals, allocations: allocationSummary(validated.rows) },
  });
  const { warnings } = await validateHeaderWarnings(ctx, id);
  return { warnings };
}

/** The warnings of a posted document after a change: what the advance flag would say now. */
async function validateHeaderWarnings(ctx: BankingCtx, id: string): Promise<{ warnings: BankingIssue[] }> {
  const h = await repo.findHeader(ctx.client, ctx.companyId, id);
  if (!h || h.counterpartyKind !== 'party' || !new Decimal(h.onAccountAmount).gt(ZERO)) return { warnings: [] };
  return { warnings: [{ code: h.docType === 'receipt' ? 'BANKING_ADVANCE_NO_GST' : 'BANKING_ON_ACCOUNT', params: { amount: h.onAccountAmount } }] };
}

/** T-2731: how customers paid in a period (cash, UPI, bank transfer...), for the dashboard. */
export async function receiptsByInstrument(ctx: { client: BankingCtx['client']; companyId: string }, q: { dateFrom: string; dateTo: string }) {
  return repo.receiptsByInstrument(ctx.client, ctx.companyId, q.dateFrom, q.dateTo);
}
