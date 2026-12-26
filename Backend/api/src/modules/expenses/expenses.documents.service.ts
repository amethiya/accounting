import {
  EXPENSE_MAX_LINES,
  EXPENSE_MAX_RECEIPTS,
  INDIAN_STATES,
  PARTY_STATES,
  PLACE_OF_SUPPLY_CODES,
  narrationFor,
  stateKindOf,
  type ExpenseBody,
  type ExpenseCategoryOption,
  type ExpenseDefaultsView,
  type ExpenseDetail,
  type ExpenseIssue,
  type ExpenseIssues,
  type ExpenseLineView,
  type ExpenseListQuery,
  type ExpenseSummary,
  type Paginated,
  type VoucherPreview,
  type SettlementBase,
  type SettlementBaseFilter,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { addDaysIso, computeForSave, vendorBillKeyOf } from './expenses.compute.js';
import * as repo from './expenses.documents.repository.js';
import { withExpensesErrors } from './expenses.errors.js';
import {
  buildExpenseVoucher,
  expenseLedgerTotals,
  expenseTaxComponents,
  ExpenseVoucherBuildError,
  type ExpenseVoucherLedgers,
} from './expenses.posting.js';
import type { ExpensesCtx } from './expenses.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { checkRequired } from '../../common/entry-rules.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as numberingService from '../numbering/numbering.service.js';
import * as reviewService from '../review/review.service.js';
import * as settingsService from '../settings/settings.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-1503 D1: the expense core. Save (create and update, which resolve, snapshot and compute), discard,
 * list, detail, validate, number allocation, the row lock, the defaults, and post and void (D5, D7), which are
 * the only writers of an expense voucher and go through `accountingService.postVoucher` / `voidVoucher`.
 *
 * Every function runs in the CALLER's transaction through `ctx.client` and never begins, commits or
 * rolls back. The service takes no permission decisions: the controller does.
 */

const ZERO = new Decimal(0);
const REVIEW_TYPE = 'expense';
const RECURRING_FEATURE = 'recurring_expenses';
const pct = (v: Decimal.Value): string => new Decimal(v).toDecimalPlaces(4).toFixed(4).replace(/0{1,2}$/, '');
const VENDOR_STATE_CODES: ReadonlySet<string> = new Set(PARTY_STATES.map((s) => s.code));
const GSTIN_STATE_CODES: ReadonlySet<string> = new Set(INDIAN_STATES.map((s) => s.code));

// ----------------------------------------------------------------- environment

export interface Environment {
  defaults: Awaited<ReturnType<typeof settingsService.getDocumentDefaults>>;
  company: { gstin: string | null; stateCode: string | null };
  today: string;
}

export async function loadEnvironment(ctx: ExpensesCtx): Promise<Environment> {
  const defaults = await settingsService.getDocumentDefaults(ctx.client, ctx.companyId);
  const company = await tenancyService.getCompanyTaxProfile(ctx.client, ctx.companyId);
  return { defaults, company, today: await repo.today(ctx.client) };
}

async function loadSupplier(ctx: ExpensesCtx, partyId: string): Promise<Awaited<ReturnType<typeof mastersService.getParty>>> {
  let party;
  try {
    party = await mastersService.getParty(ctx.client, ctx.companyId, partyId);
  } catch (err) {
    if (err instanceof AppError && err.reason === 'MASTERS_PARTY_NOT_FOUND') throw new AppError('EXPENSE_PARTY_INVALID');
    throw err;
  }
  if (party.status !== 'active' || (party.partyType !== 'supplier' && party.partyType !== 'both')) throw new AppError('EXPENSE_PARTY_INVALID');
  return party;
}

/** The financial year row that contains `date`, or null when no row exists yet (T-1401 D2). */
export async function financialYearIdOf(ctx: ExpensesCtx, date: string): Promise<string | null> {
  const years = await accountingService.listFinancialYears(ctx);
  return years.find((y) => y.startDate <= date && date <= y.endDate)?.id ?? null;
}

/** T-1501 D8: an active ledger, in an active group, whose group nature is expense. */
type CategoryProblem = 'NO_LEDGER' | 'LEDGER_NOT_EXPENSE' | 'LEDGER_INACTIVE';
function categoryLedgerProblem(ledger: mastersService.PostingLedger | undefined): CategoryProblem | null {
  if (!ledger) return 'NO_LEDGER';
  if (ledger.status !== 'active' || ledger.groupStatus !== 'active') return 'LEDGER_INACTIVE';
  if (ledger.nature !== 'expense' || ledger.isPartyControl || ledger.inDutiesTaxes || ledger.isCashOrBank) return 'LEDGER_NOT_EXPENSE';
  return null;
}

function isPaidFromUsable(ledger: mastersService.PostingLedger | undefined): boolean {
  return !!ledger && ledger.status === 'active' && ledger.groupStatus === 'active' && ledger.isCashOrBank;
}

// -------------------------------------------------------------------- prepare

export interface Prepared {
  header: repo.HeaderWrite;
  lines: repo.LineWrite[];
}

/** The body without the fields that are not stored on the expense. */
export type ExpenseSaveBody = Omit<ExpenseBody, 'receiptIds'> & { receiptIds?: string[] | undefined };

/**
 * D2, D3: resolve (category, tax rate, paid-from ledger, party), snapshot, fill defaults and compute.
 * The body carries inputs only; every amount stored here is the server's.
 */
export async function prepare(ctx: ExpensesCtx, body: ExpenseSaveBody, env: Environment): Promise<Prepared> {
  if (!env.company.stateCode && !body.placeOfSupply) throw new AppError('EXPENSE_COMPANY_STATE_REQUIRED');
  if (body.lines.length < 1 || body.lines.length > EXPENSE_MAX_LINES) {
    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { lines: [{ code: body.lines.length < 1 ? 'TOO_FEW' : 'TOO_MANY' }] } });
  }

  const placeOfSupply = body.placeOfSupply ?? env.company.stateCode!;
  if (placeOfSupply === '99' || !PLACE_OF_SUPPLY_CODES.includes(placeOfSupply)) throw new AppError('EXPENSE_PLACE_OF_SUPPLY_INVALID', { code: placeOfSupply });
  const pricesIncludeTax = body.pricesIncludeTax ?? true;
  const roundOffEnabled = body.roundOffEnabled ?? false;

  if (body.costCentreId) {
    const [centre] = await mastersService.getCostCentresByIds(ctx.client, ctx.companyId, [body.costCentreId]);
    if (centre?.status !== 'active') throw new AppError('ACCOUNTING_COST_CENTRE_INVALID', undefined, { fieldIssues: { costCentreId: [{ code: 'NOT_FOUND' }] } });
  }

  // Party and vendor snapshot (D2, T-1501 D3).
  const party = body.partyId ? await loadSupplier(ctx, body.partyId) : null;
  if (body.paymentMode === 'payable' && !party) throw new AppError('EXPENSE_PARTY_REQUIRED');

  let vendorName: string | null = null;
  let vendorGstin: string | null = null;
  let snapshotName: string | null;
  let snapshotGstin: string | null;
  let vendorStateCode: string;
  if (party) {
    snapshotName = party.name;
    snapshotGstin = party.gstin;
    vendorStateCode = party.stateCode;
  } else {
    vendorName = body.vendorName?.trim() ? body.vendorName.trim() : null;
    vendorGstin = body.vendorGstin ? body.vendorGstin.trim().toUpperCase() : null;
    snapshotName = vendorName;
    snapshotGstin = vendorGstin;
    if (vendorGstin) {
      if (!GSTIN_STATE_CODES.has(vendorGstin.slice(0, 2))) throw new AppError('EXPENSE_VENDOR_GSTIN_INVALID');
      vendorStateCode = vendorGstin.slice(0, 2);
    } else if (body.vendorStateCode) {
      if (!VENDOR_STATE_CODES.has(body.vendorStateCode)) throw new AppError('EXPENSE_VENDOR_STATE_INVALID');
      vendorStateCode = body.vendorStateCode;
    } else {
      vendorStateCode = env.company.stateCode ?? placeOfSupply;
    }
  }

  // How it was paid.
  let paidFromLedgerId: string | null = null;
  if (body.paymentMode === 'paid') {
    paidFromLedgerId = body.paidFromLedgerId ?? (await mastersService.listCashBankLedgers(ctx.client, ctx.companyId)).find((l) => l.kind === 'cash')?.id ?? null;
    if (!paidFromLedgerId) {
      throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { paidFromLedgerId: [{ code: 'REQUIRED' }] } });
    }
    const [ledger] = await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [paidFromLedgerId]);
    if (!isPaidFromUsable(ledger)) throw new AppError('EXPENSE_PAID_FROM_INVALID');
  }

  // Vendor bill identity (T-1501 D10): number, date (defaults to the expense date), key and financial year.
  const vendorBillNumber = body.vendorBillNumber?.trim() ? body.vendorBillNumber.trim() : null;
  const vendorBillKey = vendorBillNumber ? vendorBillKeyOf(vendorBillNumber) : null;
  const vendorBillDate = body.vendorBillDate ?? (vendorBillNumber ? body.date : null);
  if (vendorBillDate && vendorBillDate > body.date) throw new AppError('EXPENSE_VENDOR_BILL_DATE_INVALID');
  const vendorBillFyId = vendorBillKey && vendorBillDate ? await financialYearIdOf(ctx, vendorBillDate) : null;

  // dueDate (payable): the given one, else the bill date (or the expense date) plus credit days.
  let dueDate: string | null = null;
  if (body.paymentMode === 'payable') {
    const base = vendorBillDate ?? body.date;
    dueDate = body.dueDate ?? addDaysIso(base, party?.creditDays ?? env.defaults.defaultPaymentTermsDays);
    if (dueDate < base) throw new AppError('EXPENSE_DUE_DATE_INVALID');
  }

  // Categories, their ledgers and tax rates, batched.
  const categories = new Map((await mastersService.getExpenseCategoriesByIds(ctx.client, ctx.companyId, body.lines.map((l) => l.categoryId))).map((c) => [c.id, c]));
  const categoryLedgers = new Map(
    (await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [...categories.values()].map((c) => c.ledgerId).filter((x): x is string => !!x))).map((l) => [l.id, l]),
  );
  const rateIds = body.lines.map((l) => l.taxRateId).filter((x): x is string => !!x);
  const rates = new Map((await mastersService.getTaxRatesByIds(ctx.client, ctx.companyId, rateIds)).map((r) => [r.id, r]));

  const bases = body.lines.map((l, i) => {
    const lineNo = i + 1;
    const category = categories.get(l.categoryId);
    if (!category || category.status !== 'active') throw new AppError('EXPENSE_CATEGORY_INVALID', { lineNo });
    if (!category.ledgerId || categoryLedgerProblem(categoryLedgers.get(category.ledgerId)) !== null) throw new AppError('EXPENSE_CATEGORY_LEDGER_INVALID', { lineNo });
    const rate = l.taxRateId ? rates.get(l.taxRateId) : null;
    if (l.taxRateId && (!rate || rate.status !== 'active')) throw new AppError('EXPENSE_TAX_RATE_INVALID', { lineNo });
    return { l, lineNo, category, ledgerId: category.ledgerId, rate: rate ?? null, reverseCharge: l.reverseCharge ?? false, itcEligibility: l.itcEligibility ?? 'eligible' };
  });

  const computed = computeForSave(
    {
      vendorStateCode,
      placeOfSupply,
      pricesIncludeTax,
      roundOff: roundOffEnabled,
      vendorRegistered: !!snapshotGstin,
      recipientRegistered: !!env.company.gstin,
    },
    bases.map((b) => ({
      ledgerId: b.ledgerId,
      amount: new Decimal(b.l.amount).toFixed(2),
      taxRate: b.rate ? b.rate.rate : null,
      cessRate: b.rate ? b.rate.cessRate : null,
      reverseCharge: b.reverseCharge,
      itcEligibility: b.itcEligibility,
    })),
  );

  const lines: repo.LineWrite[] = bases.map((b, i) => {
    const r = computed.lines[i]!;
    return {
      lineNo: b.lineNo,
      categoryId: b.category.id,
      categoryName: b.category.name,
      ledgerId: b.ledgerId,
      description: b.l.description?.length ? b.l.description : null,
      sacCode: b.l.sacCode ?? null,
      amount: new Decimal(b.l.amount).toFixed(2),
      taxRateId: b.rate?.id ?? null,
      // The applied rates (T-1401 D3, D5): 0 for an unregistered vendor's non-RCM line, and for "No GST".
      taxRate: new Decimal(r.appliedTaxRate).toFixed(4),
      cessRate: new Decimal(r.appliedCessRate).toFixed(4),
      cgstRate: new Decimal(r.cgstRate).toFixed(4),
      sgstRate: new Decimal(r.sgstRate).toFixed(4),
      igstRate: new Decimal(r.igstRate).toFixed(4),
      taxableAmount: r.taxableAmount,
      cgstAmount: r.cgstAmount,
      sgstAmount: r.sgstAmount,
      igstAmount: r.igstAmount,
      cessAmount: r.cessAmount,
      reverseCharge: b.reverseCharge,
      itcEligibility: b.itcEligibility,
      itcAmount: r.itcAmount,
      costTaxAmount: r.costTaxAmount,
      // The document value of the line: taxable plus all tax (the schema CHECK), whoever pays the tax.
      lineTotal: new Decimal(r.taxableAmount).plus(r.cgstAmount).plus(r.sgstAmount).plus(r.igstAmount).plus(r.cessAmount).toFixed(2),
    };
  });

  const t = computed.totals;
  const header: repo.HeaderWrite = {
    date: body.date,
    paymentMode: body.paymentMode,
    paidFromLedgerId,
    partyId: party?.id ?? null,
    dueDate,
    vendorName,
    vendorGstin,
    vendorSnapshotName: snapshotName,
    vendorSnapshotGstin: snapshotGstin,
    vendorStateCode,
    vendorRegistered: !!snapshotGstin,
    vendorBillNumber,
    vendorBillKey,
    vendorBillDate,
    vendorBillFyId,
    recipientGstin: env.company.gstin,
    recipientStateCode: env.company.stateCode,
    placeOfSupply,
    taxRegime: computed.regime,
    pricesIncludeTax,
    roundOffEnabled,
    reference: body.reference?.length ? body.reference : null,
    notes: narrationFor(await settingsService.getEntryRules(ctx.client, ctx.companyId, 'expense'), body.notes, { party: snapshotName, reference: vendorBillNumber ?? body.reference, date: body.date }),
    costCentreId: body.costCentreId ?? null,
    grossTotal: t.grossTotal,
    taxableTotal: t.taxableTotal,
    cgstTotal: t.cgstTotal,
    sgstTotal: t.sgstTotal,
    igstTotal: t.igstTotal,
    cessTotal: t.cessTotal,
    rcmTaxTotal: t.rcmTaxTotal,
    itcTotal: t.itcTotal,
    costTaxTotal: t.costTaxTotal,
    roundOff: t.roundOff,
    grandTotal: t.grandTotal,
  };
  return { header, lines };
}

// ---------------------------------------------------------------------- audit

type AuditStep = 'created' | 'updated' | 'posted' | 'discarded' | 'voided';
const AUDIT: Record<AuditStep, string> = {
  created: AUDIT_ACTIONS.EXPENSE_CREATED,
  updated: AUDIT_ACTIONS.EXPENSE_UPDATED,
  posted: AUDIT_ACTIONS.EXPENSE_POSTED,
  discarded: AUDIT_ACTIONS.EXPENSE_DISCARDED,
  voided: AUDIT_ACTIONS.EXPENSE_VOIDED,
};

const actorOf = (ctx: ExpensesCtx) => ({ userId: ctx.actor.userId, ...(ctx.actor.ip ? { ip: ctx.actor.ip } : {}), ...(ctx.actor.requestId ? { requestId: ctx.actor.requestId } : {}) });

/** Summaries carry number, date, party id, payment mode, total and line count: never line detail, notes or vendor text. */
export async function audit(
  ctx: ExpensesCtx,
  step: AuditStep,
  header: Pick<repo.HeaderRow, 'id' | 'number' | 'date' | 'partyId' | 'paymentMode' | 'grandTotal'>,
  lineCount: number,
  extra: Record<string, unknown> = {},
): Promise<void> {
  await recordOn(
    ctx.client,
    {
      action: AUDIT[step],
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'expense',
      entityId: header.id,
      summary: { number: header.number, date: header.date, partyId: header.partyId, paymentMode: header.paymentMode, grandTotal: header.grandTotal, lineCount, ...extra },
    },
    actorOf(ctx),
  );
}

// ------------------------------------------------------------- lock and checks

/** `FOR UPDATE` on the header; a missing expense is not found. */
export async function lockExpense(ctx: ExpensesCtx, id: string): Promise<repo.HeaderRow> {
  const header = await repo.findHeader(ctx.client, ctx.companyId, id, true);
  if (!header) throw new AppError('EXPENSE_NOT_FOUND');
  return header;
}

export function assertState(header: repo.HeaderRow, allowed: repo.HeaderRow['status'], action: string, expectedVersion?: number): void {
  if (header.status !== allowed) throw new AppError('EXPENSE_STATE_INVALID', { status: header.status, action });
  if (expectedVersion !== undefined && header.version !== expectedVersion) {
    throw new AppError('EXPENSE_VERSION_CONFLICT', { expected: expectedVersion, current: header.version });
  }
}

// ---------------------------------------------------------------- receipts

/**
 * D8: "link these receipts too". Never unlinks. Each must be live, of this company, and unlinked or already
 * linked to this expense; at most 5 live receipts in total. Allowed on a draft only (the caller is a save).
 * Does not bump the expense version. T-1505 calls this through the service.
 */
export async function linkReceipts(ctx: ExpensesCtx, expenseId: string, receiptIds: readonly string[]): Promise<number> {
  const wanted = [...new Set(receiptIds)];
  if (wanted.length === 0) return 0;
  const found = new Map((await repo.lockReceipts(ctx.client, ctx.companyId, wanted)).map((r) => [r.id, r]));
  const toLink: string[] = [];
  for (const id of wanted) {
    const receipt = found.get(id);
    if (!receipt || (receipt.expenseId !== null && receipt.expenseId !== expenseId)) throw new AppError('EXPENSE_RECEIPT_INVALID', { receiptId: id });
    if (receipt.expenseId === null) toLink.push(id);
  }
  if (toLink.length === 0) return 0;
  const existing = await repo.countLiveReceipts(ctx.client, ctx.companyId, expenseId);
  if (existing + toLink.length > EXPENSE_MAX_RECEIPTS) throw new AppError('EXPENSE_RECEIPT_LIMIT', { max: EXPENSE_MAX_RECEIPTS });
  for (const id of toLink) {
    await repo.linkReceipt(ctx.client, ctx.companyId, id, expenseId, ctx.actor.userId);
    await recordOn(
      ctx.client,
      {
        action: AUDIT_ACTIONS.EXPENSE_RECEIPT_LINKED,
        scopeType: 'company',
        scopeId: ctx.companyId,
        companyId: ctx.companyId,
        entityType: 'expense_receipt',
        entityId: id,
        summary: { expenseId },
      },
      actorOf(ctx),
    );
  }
  return toLink.length;
}

// ---------------------------------------------------------------------- writes

/**
 * Creates a draft. `idempotency` makes the call replay-safe: the same key and body returns the earlier
 * expense (`replayed: true`), the same key with other content is `EXPENSE_IDEMPOTENCY_MISMATCH`.
 */
type CreateDraftOpts = { idempotency?: { key: string; hash: string } | undefined; recurring?: { profileId: string; occurrence: string } | undefined };

/** T-4201 D6: a database guard trip (BKS01) is a 409, never a 500. */
export function createDraft(ctx: ExpensesCtx, body: ExpenseSaveBody, opts: CreateDraftOpts = {}): Promise<{ id: string; replayed: boolean }> {
  return withExpensesErrors(() => createDraftImpl(ctx, body, opts));
}

async function createDraftImpl(ctx: ExpensesCtx, body: ExpenseSaveBody, opts: CreateDraftOpts): Promise<{ id: string; replayed: boolean }> {
  if (opts.idempotency) {
    await repo.lockIdempotencyKey(ctx.client, ctx.companyId, opts.idempotency.key);
    const earlier = await repo.findByIdempotencyKey(ctx.client, ctx.companyId, opts.idempotency.key);
    if (earlier) {
      if (earlier.idempotencyHash !== opts.idempotency.hash) throw new AppError('EXPENSE_IDEMPOTENCY_MISMATCH');
      return { id: earlier.id, replayed: true };
    }
  }
  const env = await loadEnvironment(ctx);
  const { header, lines } = await prepare(ctx, body, env);
  const id = await repo.insertHeader(ctx.client, ctx.companyId, {
    ...header,
    createdBy: ctx.actor.userId,
    ...(opts.idempotency ? { idempotencyKey: opts.idempotency.key, idempotencyHash: opts.idempotency.hash } : {}),
    ...(opts.recurring ? { recurringProfileId: opts.recurring.profileId, recurringOccurrence: opts.recurring.occurrence } : {}),
  });
  await repo.insertLines(ctx.client, ctx.companyId, id, lines);
  const linked = await linkReceipts(ctx, id, body.receiptIds ?? []);
  await audit(ctx, 'created', { id, number: null, date: body.date, partyId: header.partyId ?? null, paymentMode: body.paymentMode, grandTotal: header.grandTotal ?? '0.00' }, lines.length, linked ? { receiptsLinked: linked } : {});
  return { id, replayed: false };
}

/** Replaces every line (D1). Only a draft, and only at the version the caller saw. */
export function updateDraft(ctx: ExpensesCtx, id: string, body: ExpenseSaveBody, expectedVersion: number): Promise<void> {
  return withExpensesErrors(() => updateDraftImpl(ctx, id, body, expectedVersion));
}

async function updateDraftImpl(ctx: ExpensesCtx, id: string, body: ExpenseSaveBody, expectedVersion: number): Promise<void> {
  const current = await lockExpense(ctx, id);
  assertState(current, 'draft', 'edited', expectedVersion);
  const env = await loadEnvironment(ctx);
  const { header, lines } = await prepare(ctx, body, env);
  await repo.deleteLines(ctx.client, ctx.companyId, id);
  await repo.insertLines(ctx.client, ctx.companyId, id, lines);
  await repo.updateHeader(ctx.client, ctx.companyId, id, header, ctx.actor.userId);
  const linked = await linkReceipts(ctx, id, body.receiptIds ?? []);
  await audit(ctx, 'updated', { id, number: current.number, date: body.date, partyId: header.partyId ?? null, paymentMode: body.paymentMode, grandTotal: header.grandTotal ?? '0.00' }, lines.length, {
    previousDate: current.date,
    ...(linked ? { receiptsLinked: linked } : {}),
  });
}

/** Discards an unnumbered draft. A numbered expense is voided, never discarded. */
export function discardDraft(ctx: ExpensesCtx, id: string, expectedVersion: number): Promise<void> {
  return withExpensesErrors(() => discardDraftImpl(ctx, id, expectedVersion));
}

async function discardDraftImpl(ctx: ExpensesCtx, id: string, expectedVersion: number): Promise<void> {
  const current = await lockExpense(ctx, id);
  assertState(current, 'draft', 'discarded', expectedVersion);
  if (current.number !== null) throw new AppError('EXPENSE_STATE_INVALID', { status: 'numbered', action: 'discarded' });
  await repo.markDiscarded(ctx.client, ctx.companyId, id, ctx.actor.userId);
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);
  await audit(ctx, 'discarded', current, lines.length);
}

/** Allocates the number from the expense series in the financial year of the date, unless the expense already has one. */
export async function allocateNumber(
  ctx: ExpensesCtx,
  header: repo.HeaderRow,
  fy: { id: string; token: string },
): Promise<{ number: string; seriesKey: string; seq: number }> {
  if (header.number !== null && header.seriesKey !== null && header.seriesSeq !== null) {
    return { number: header.number, seriesKey: header.seriesKey, seq: Number(header.seriesSeq) };
  }
  return numberingService.allocate(ctx.client, { companyId: ctx.companyId, financialYearId: fy.id, fyToken: fy.token, seriesKey: 'expenses.expense' });
}

// -------------------------------------------------------------------- validate

const toIssue = (err: AppError): ExpenseIssue => {
  const lineNo = typeof err.params?.lineNo === 'number' ? err.params.lineNo : undefined;
  return { code: err.reason, ...(err.params ? { params: err.params as Record<string, string | number> } : {}), ...(lineNo !== undefined ? { lineNo } : {}) };
};

/**
 * D4: the one validation (read-only), reused by the detail, by post and by the review adapter (T-1504).
 * `mode: 'post'` runs the full date rules and makes a posted duplicate vendor bill blocking; on a draft it is
 * a warning. Warnings never block (Q-EXP-17 A, Q-EXP-18 A).
 */
export async function validateHeader(
  ctx: ExpensesCtx,
  header: repo.HeaderRow,
  lines: repo.LineRow[],
  mode: 'draft' | 'post',
  env?: Environment,
): Promise<ExpenseIssues> {
  const e = env ?? (await loadEnvironment(ctx));
  const blocking: ExpenseIssue[] = [];
  const warnings: ExpenseIssue[] = [];
  const guard = async (fn: () => Promise<void> | void): Promise<void> => {
    try {
      await fn();
    } catch (err) {
      if (err instanceof AppError) blocking.push(toIssue(err));
      else throw err;
    }
  };

  if (lines.length < 1 || lines.length > EXPENSE_MAX_LINES) blocking.push({ code: 'REQUEST_VALIDATION_FAILED' });
  if (!e.company.stateCode) blocking.push({ code: 'EXPENSE_COMPANY_STATE_REQUIRED' });
  if (mode === 'post') {
    await guard(async () => {
      await accountingService.assertDocumentDate(ctx, header.date, { dryRun: true });
    });
  }
  if (!PLACE_OF_SUPPLY_CODES.includes(header.placeOfSupply)) blocking.push({ code: 'EXPENSE_PLACE_OF_SUPPLY_INVALID', params: { code: header.placeOfSupply } });

  // Party (payable needs an active supplier; a paid expense that names one is checked too).
  if (header.partyId) {
    await guard(async () => {
      await loadSupplier(ctx, header.partyId!);
    });
  } else if (header.paymentMode === 'payable') {
    blocking.push({ code: 'EXPENSE_PARTY_REQUIRED' });
  }

  // Paid-from ledger.
  if (header.paymentMode === 'paid') {
    const [ledger] = header.paidFromLedgerId ? await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [header.paidFromLedgerId]) : [];
    if (!isPaidFromUsable(ledger)) blocking.push({ code: 'EXPENSE_PAID_FROM_INVALID' });
  }

  // Categories, their ledgers and tax rates: a deactivation since saving blocks.
  const categories = new Map((await mastersService.getExpenseCategoriesByIds(ctx.client, ctx.companyId, lines.map((l) => l.categoryId))).map((c) => [c.id, c]));
  const ledgers = new Map((await mastersService.getPostingLedgers(ctx.client, ctx.companyId, lines.map((l) => l.ledgerId))).map((l) => [l.id, l]));
  const rates = new Map((await mastersService.getTaxRatesByIds(ctx.client, ctx.companyId, lines.map((l) => l.taxRateId).filter((x): x is string => !!x))).map((r) => [r.id, r]));
  for (const l of lines) {
    const at = { params: { lineNo: l.lineNo }, lineNo: l.lineNo };
    const category = categories.get(l.categoryId);
    if (!category || category.status !== 'active') blocking.push({ code: 'EXPENSE_CATEGORY_INVALID', ...at });
    if (categoryLedgerProblem(ledgers.get(l.ledgerId)) !== null) blocking.push({ code: 'EXPENSE_CATEGORY_LEDGER_INVALID', ...at });
    if (l.taxRateId) {
      const rate = rates.get(l.taxRateId);
      if (!rate || rate.status !== 'active') blocking.push({ code: 'EXPENSE_TAX_RATE_INVALID', ...at });
    } else if (l.reverseCharge) {
      blocking.push({ code: 'EXPENSE_RCM_NEEDS_TAX_RATE', ...at });
    }
    // Reverse charge is the recipient's own liability, so it needs the company's GSTIN (as snapshotted at save).
    if (l.reverseCharge && !header.recipientGstin) blocking.push({ code: 'EXPENSE_RCM_REQUIRES_GSTIN', ...at });
  }

  if (header.vendorBillDate && header.vendorBillDate > header.date) blocking.push({ code: 'EXPENSE_VENDOR_BILL_DATE_INVALID' });
  const grand = new Decimal(header.grandTotal);
  if (!grand.gt(ZERO)) blocking.push({ code: 'EXPENSE_TOTAL_ZERO' });
  if (!new Decimal(header.roundOff).isZero() && !e.defaults.roundOff.ledger) blocking.push({ code: 'EXPENSE_ROUND_OFF_LEDGER_MISSING' });

  // Duplicate vendor bill (T-1501 D10, Q-EXP-07 A).
  if (header.vendorBillKey && header.vendorBillDate) {
    const fyId = await financialYearIdOf(ctx, header.vendorBillDate);
    const base = { partyId: header.partyId, vendorGstin: header.vendorSnapshotGstin, fyId, key: header.vendorBillKey, excludeId: header.id };
    for (const d of await repo.findDuplicateBills(ctx.client, ctx.companyId, { ...base, statuses: ['posted'] })) {
      const issue: ExpenseIssue = { code: 'EXPENSE_VENDOR_BILL_DUPLICATE', params: { expenseId: d.id, number: d.number ?? '' } };
      (mode === 'post' ? blocking : warnings).push(issue);
    }
    for (const d of await repo.findDuplicateBills(ctx.client, ctx.companyId, { ...base, statuses: ['draft'] })) {
      warnings.push({ code: 'EXPENSE_VENDOR_BILL_DUPLICATE', params: { expenseId: d.id, number: d.number ?? '' } });
    }
  }

  checkRequired(await settingsService.getEntryRules(ctx.client, ctx.companyId, 'expense'), { blocking, warnings }, { narration: header.notes, reference: header.vendorBillNumber ?? header.reference });

  // ---- warnings
  if (new Decimal(header.itcTotal).gt(ZERO) && !header.vendorBillNumber) warnings.push({ code: 'EXPENSE_BILL_NUMBER_MISSING' });
  if ((await repo.countLiveReceipts(ctx.client, ctx.companyId, header.id)) === 0) warnings.push({ code: 'EXPENSE_RECEIPT_MISSING' });
  if (header.date > e.today) warnings.push({ code: 'DATE_IN_FUTURE', params: { date: header.date, today: e.today } });
  if (header.vendorSnapshotGstin && header.vendorSnapshotGstin.slice(0, 2) !== header.vendorStateCode) {
    warnings.push({ code: 'EXPENSE_GSTIN_STATE_MISMATCH', params: { gstinState: header.vendorSnapshotGstin.slice(0, 2), stateCode: header.vendorStateCode } });
  }
  return { blocking, warnings };
}

/** `validate(ctx, id)` (D1): read-only validation of a stored expense; post mode by default (reused by T-1504). */
export async function validate(ctx: ExpensesCtx, id: string, mode: 'draft' | 'post' = 'post'): Promise<ExpenseIssues> {
  const header = await repo.findHeader(ctx.client, ctx.companyId, id);
  if (!header) throw new AppError('EXPENSE_NOT_FOUND');
  return validateHeader(ctx, header, await repo.listLines(ctx.client, ctx.companyId, id), mode);
}

/** Rethrows the first blocking issue as its typed error (post and submit refuse with the reason). */
export function throwFirstBlocking(issues: ExpenseIssues): void {
  const first = issues.blocking[0];
  if (!first) return;
  throw new AppError(first.code as never, (first.params ?? {}) as never);
}

// ------------------------------------------------------------- voucher preview

/** The ledgers a posting of this expense uses (D6). Resolves the logical defaults, provisioning a missing one in the caller's transaction. */
export async function ledgersFor(ctx: ExpensesCtx, header: repo.HeaderRow, lines: repo.LineRow[], env: Environment): Promise<ExpenseVoucherLedgers> {
  let counterparty: string;
  if (header.paymentMode === 'paid') {
    if (!header.paidFromLedgerId) throw new AppError('EXPENSE_PAID_FROM_INVALID');
    counterparty = header.paidFromLedgerId;
  } else {
    const [target] = header.partyId ? await mastersService.getPartyPostingTargets(ctx.client, ctx.companyId, [header.partyId]) : [];
    if (!target || target.status !== 'active' || !target.ledgerId || !target.ledgerActive) throw new AppError('EXPENSE_PARTY_INVALID');
    counterparty = target.ledgerId;
  }
  const { itc, rcm } = expenseTaxComponents(lines);
  const wanted: string[] = [];
  if (itc.cgst.gt(0)) wanted.push('input_cgst');
  if (itc.sgst.gt(0)) wanted.push('input_sgst');
  if (itc.igst.gt(0)) wanted.push('input_igst');
  if (itc.cess.gt(0)) wanted.push('input_cess');
  if (rcm.cgst.gt(0)) wanted.push('rcm_cgst_payable');
  if (rcm.sgst.gt(0)) wanted.push('rcm_sgst_payable');
  if (rcm.igst.gt(0)) wanted.push('rcm_igst_payable');
  if (rcm.cess.gt(0)) wanted.push('rcm_cess_payable');
  const resolved = (await accountingService.resolveLedgerDefaults(ctx, wanted as never)) as unknown as Record<string, { id: string } | undefined>;
  return {
    counterparty,
    inputCgst: resolved.input_cgst?.id ?? '',
    inputSgst: resolved.input_sgst?.id ?? '',
    inputIgst: resolved.input_igst?.id ?? '',
    inputCess: resolved.input_cess?.id ?? '',
    rcmCgstPayable: resolved.rcm_cgst_payable?.id ?? '',
    rcmSgstPayable: resolved.rcm_sgst_payable?.id ?? '',
    rcmIgstPayable: resolved.rcm_igst_payable?.id ?? '',
    rcmCessPayable: resolved.rcm_cess_payable?.id ?? '',
    roundOff: env.defaults.roundOff.ledger?.id ?? null,
  };
}

export function voucherFor(header: repo.HeaderRow, lines: repo.LineRow[], ledgers: ExpenseVoucherLedgers) {
  try {
    return buildExpenseVoucher({ date: header.date, paymentMode: header.paymentMode, grandTotal: header.grandTotal, roundOff: header.roundOff, costCentreId: header.costCentreId }, lines, ledgers);
  } catch (err) {
    if (err instanceof ExpenseVoucherBuildError) throw new AppError('EXPENSE_ROUND_OFF_LEDGER_MISSING');
    throw err;
  }
}

export async function previewOf(ctx: ExpensesCtx, header: repo.HeaderRow, lines: repo.LineRow[], env: Environment): Promise<VoucherPreview | null> {
  try {
    const ledgers = await ledgersFor(ctx, header, lines, env);
    const voucher = voucherFor(header, lines, ledgers);
    const info = new Map((await mastersService.listReportLedgers(ctx.client, ctx.companyId, voucher.lines.map((l) => l.ledgerId))).map((l) => [l.id, l]));
    const totalDebit = voucher.lines.reduce((s, l) => s.plus(l.debit), ZERO);
    const totalCredit = voucher.lines.reduce((s, l) => s.plus(l.credit), ZERO);
    return {
      type: voucher.type,
      date: voucher.date,
      narration: null,
      lines: voucher.lines.map((l) => ({
        ledgerId: l.ledgerId,
        ledgerName: info.get(l.ledgerId)?.name ?? '',
        groupName: info.get(l.ledgerId)?.groupName ?? '',
        debit: l.debit,
        credit: l.credit,
        narration: null,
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

// ------------------------------------------------------------------------ views

const categoriesLabel = (names: string[]): string[] => {
  const distinct = [...new Set(names)];
  return distinct.length > 3 ? [...distinct.slice(0, 3), `+${distinct.length - 3}`] : distinct;
};

async function summaries(ctx: ExpensesCtx, headers: repo.HeaderRow[]): Promise<ExpenseSummary[]> {
  const ids = headers.map((h) => h.id);
  const names = await repo.listUserNames(ctx.client, headers.map((h) => h.createdBy));
  const heads = await reviewService.getReviewHeads(ctx.client, ctx.companyId, REVIEW_TYPE, ids);
  const categoryNames = await repo.listCategoryNames(ctx.client, ctx.companyId, ids);
  const receiptCounts = await repo.receiptCounts(ctx.client, ctx.companyId, ids);
  const paidFrom = new Map(
    (await mastersService.getPostingLedgers(ctx.client, ctx.companyId, headers.map((h) => h.paidFromLedgerId).filter((x): x is string => !!x))).map((l) => [l.id, l.name]),
  );
  return headers.map((h) => ({
    id: h.id,
    number: h.number,
    date: h.date,
    status: h.status,
    paymentMode: h.paymentMode,
    paidFrom: h.paidFromLedgerId ? { id: h.paidFromLedgerId, name: paidFrom.get(h.paidFromLedgerId) ?? '' } : null,
    party: h.partyId ? { id: h.partyId, name: h.vendorSnapshotName ?? '' } : null,
    vendorName: h.vendorSnapshotName,
    vendorBillNumber: h.vendorBillNumber,
    categories: categoriesLabel(categoryNames.get(h.id) ?? []),
    grandTotal: h.grandTotal,
    itcTotal: h.itcTotal,
    dueDate: h.dueDate,
    receiptCount: receiptCounts.get(h.id) ?? 0,
    createdBy: { id: h.createdBy, name: names.get(h.createdBy) ?? '' },
    createdAt: h.createdAt,
    postedAt: h.postedAt,
    review: heads.get(h.id) ?? null,
  }));
}

export async function list(ctx: ExpensesCtx, query: ExpenseListQuery): Promise<Paginated<ExpenseSummary>> {
  const onlyIds = query.reviewState ? await reviewService.getDocumentIdsByState(ctx.client, ctx.companyId, REVIEW_TYPE, query.reviewState) : undefined;
  const { rows, total } = await repo.listHeaders(ctx.client, ctx.companyId, {
    status: query.status,
    paymentMode: query.paymentMode,
    partyId: query.partyId,
    categoryId: query.categoryId,
    paidFromLedgerId: query.paidFromLedgerId,
    from: query.from,
    to: query.to,
    hasReceipt: query.hasReceipt,
    search: query.search,
    onlyIds,
    sort: query.sort,
    order: query.order,
    page: query.page,
    pageSize: query.pageSize,
  });
  return { data: await summaries(ctx, rows), page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) };
}

/** T-1506: the newest expenses a recurring profile generated, for the profile's detail. */
export async function listForRecurringProfile(ctx: ExpensesCtx, profileId: string, limit: number): Promise<ExpenseSummary[]> {
  const { rows } = await repo.listHeaders(ctx.client, ctx.companyId, { recurringProfileId: profileId, sort: 'date', order: 'desc', page: 1, pageSize: limit });
  return summaries(ctx, rows);
}

/**
 * The full detail (D9): `voucherPreview` only for a caller holding `expenses.approve` and only while the
 * expense is a draft; issues are computed for a draft only.
 */
export async function getDetail(ctx: ExpensesCtx, id: string, opts: { issues?: ExpenseIssues } = {}): Promise<ExpenseDetail> {
  const header = await repo.findHeader(ctx.client, ctx.companyId, id);
  if (!header) throw new AppError('EXPENSE_NOT_FOUND');
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);
  const env = await loadEnvironment(ctx);
  const [summary] = await summaries(ctx, [header]);

  const masterRates = new Map((await mastersService.getTaxRatesByIds(ctx.client, ctx.companyId, lines.map((l) => l.taxRateId).filter((x): x is string => !!x))).map((r) => [r.id, r]));
  const ledgerNames = new Map((await mastersService.getPostingLedgers(ctx.client, ctx.companyId, lines.map((l) => l.ledgerId))).map((l) => [l.id, l.name]));
  const voucherRef = header.voucherId ? (await accountingService.getVoucherRefs(ctx.client, ctx.companyId, [header.voucherId]))[0] : undefined;
  const receiptRows = await repo.listReceipts(ctx.client, ctx.companyId, [id]);
  const uploaderNames = await repo.listUserNames(ctx.client, receiptRows.map((r) => r.uploadedBy));
  const [costCentre] = header.costCentreId ? await mastersService.getCostCentresByIds(ctx.client, ctx.companyId, [header.costCentreId]) : [];
  const recurringName = header.recurringProfileId ? await repo.recurringProfileName(ctx.client, ctx.companyId, header.recurringProfileId) : null;

  const issues = opts.issues ?? (header.status === 'draft' ? await validateHeader(ctx, header, lines, 'draft', env) : { blocking: [], warnings: [] });
  const canApprove = ctx.permissions.has('expenses.approve');
  const voucherPreview = canApprove && header.status === 'draft' ? await previewOf(ctx, header, lines, env) : null;

  const lineViews: ExpenseLineView[] = lines.map((l) => {
    const master = l.taxRateId ? masterRates.get(l.taxRateId) : undefined;
    return {
      id: l.id,
      lineNo: l.lineNo,
      category: { id: l.categoryId, name: l.categoryName },
      ledger: { id: l.ledgerId, name: ledgerNames.get(l.ledgerId) ?? '' },
      description: l.description,
      sacCode: l.sacCode,
      amount: l.amount,
      taxRate: l.taxRateId
        ? {
            id: l.taxRateId,
            name: master?.name ?? '',
            rate: pct(master?.rate ?? l.taxRate),
            cessRate: pct(master?.cessRate ?? l.cessRate),
            appliedRate: pct(l.taxRate),
            appliedCessRate: pct(l.cessRate),
          }
        : null,
      taxableAmount: l.taxableAmount,
      cgstRate: l.cgstRate,
      cgstAmount: l.cgstAmount,
      sgstRate: l.sgstRate,
      sgstAmount: l.sgstAmount,
      igstRate: l.igstRate,
      igstAmount: l.igstAmount,
      cessAmount: l.cessAmount,
      reverseCharge: l.reverseCharge,
      itcEligibility: l.itcEligibility,
      itcAmount: l.itcAmount,
      costTaxAmount: l.costTaxAmount,
      lineTotal: l.lineTotal,
    };
  });

  const { itc, rcm } = expenseTaxComponents(lines);
  return {
    ...summary!,
    version: header.version,
    vendor: {
      name: header.vendorSnapshotName,
      gstin: header.vendorSnapshotGstin,
      stateCode: header.vendorStateCode,
      registered: header.vendorRegistered,
      source: header.partyId ? 'party' : header.vendorSnapshotName || header.vendorSnapshotGstin ? 'typed' : 'none',
    },
    recipient: { gstin: header.recipientGstin, stateCode: header.recipientStateCode },
    vendorBillDate: header.vendorBillDate,
    placeOfSupply: header.placeOfSupply,
    taxRegime: header.taxRegime,
    stateHalfLabel: stateKindOf(header.vendorStateCode) === 'ut' ? 'UTGST' : 'SGST',
    pricesIncludeTax: header.pricesIncludeTax,
    roundOffEnabled: header.roundOffEnabled,
    reference: header.reference,
    notes: header.notes,
    costCentre: costCentre ? { id: costCentre.id, name: costCentre.name } : null,
    lines: lineViews,
    totals: {
      grossTotal: header.grossTotal,
      discountTotal: '0.00',
      taxableTotal: header.taxableTotal,
      cgstTotal: header.cgstTotal,
      sgstTotal: header.sgstTotal,
      igstTotal: header.igstTotal,
      cessTotal: header.cessTotal,
      rcmCgst: rcm.cgst.toFixed(2),
      rcmSgst: rcm.sgst.toFixed(2),
      rcmIgst: rcm.igst.toFixed(2),
      rcmCess: rcm.cess.toFixed(2),
      rcmTaxTotal: header.rcmTaxTotal,
      itcCgst: itc.cgst.toFixed(2),
      itcSgst: itc.sgst.toFixed(2),
      itcIgst: itc.igst.toFixed(2),
      itcCess: itc.cess.toFixed(2),
      itcTotal: header.itcTotal,
      costTaxTotal: header.costTaxTotal,
      roundOff: header.roundOff,
      grandTotal: header.grandTotal,
    },
    breakup: groupBreakup(lines),
    ledgerTotals: expenseLedgerTotals(lines),
    issues,
    receipts: receiptRows.map((r) => ({
      id: r.id,
      fileName: r.fileName,
      contentType: r.contentType,
      sizeBytes: r.sizeBytes,
      status: r.status,
      uploadedBy: { id: r.uploadedBy, name: uploaderNames.get(r.uploadedBy) ?? '' },
      createdAt: r.createdAt,
    })),
    voucher: voucherRef && voucherRef.number ? { id: voucherRef.id, number: voucherRef.number, type: voucherRef.type } : null,
    voucherPreview,
    recurringProfile: header.recurringProfileId ? { id: header.recurringProfileId, name: recurringName ?? '' } : null,
    voidReason: header.voidReason,
  };
}

function groupBreakup(lines: repo.LineRow[]): ExpenseDetail['breakup'] {
  const groups = new Map<string, { taxRate: Decimal; cessRate: Decimal; reverseCharge: boolean; taxable: Decimal; cgst: Decimal; sgst: Decimal; igst: Decimal; cess: Decimal }>();
  for (const l of lines) {
    const key = `${new Decimal(l.taxRate).toFixed(4)}|${new Decimal(l.cessRate).toFixed(4)}|${l.reverseCharge ? 1 : 0}`;
    const g = groups.get(key) ?? { taxRate: new Decimal(l.taxRate), cessRate: new Decimal(l.cessRate), reverseCharge: l.reverseCharge, taxable: ZERO, cgst: ZERO, sgst: ZERO, igst: ZERO, cess: ZERO };
    g.taxable = g.taxable.plus(l.taxableAmount);
    g.cgst = g.cgst.plus(l.cgstAmount);
    g.sgst = g.sgst.plus(l.sgstAmount);
    g.igst = g.igst.plus(l.igstAmount);
    g.cess = g.cess.plus(l.cessAmount);
    groups.set(key, g);
  }
  return [...groups.values()]
    .sort((a, b) => Number(a.reverseCharge) - Number(b.reverseCharge) || a.taxRate.comparedTo(b.taxRate) || a.cessRate.comparedTo(b.cessRate))
    .map((g) => ({
      taxRate: pct(g.taxRate),
      cessRate: pct(g.cessRate),
      reverseCharge: g.reverseCharge,
      taxable: g.taxable.toFixed(2),
      cgst: g.cgst.toFixed(2),
      sgst: g.sgst.toFixed(2),
      igst: g.igst.toFixed(2),
      cess: g.cess.toFixed(2),
    }));
}

// ---------------------------------------------------------------- defaults

/** `GET /expenses/defaults` (T-1503 #1, D12): what the new-expense form needs in one call. */
export async function getDefaults(ctx: ExpensesCtx): Promise<ExpenseDefaultsView> {
  const env = await loadEnvironment(ctx);
  const paidFromLedgers = await mastersService.listCashBankLedgers(ctx.client, ctx.companyId);
  const cash = paidFromLedgers.find((l) => l.kind === 'cash') ?? null;
  const categories = await mastersService.listActiveExpenseCategories(ctx.client, ctx.companyId, 500);
  const ledgers = new Map((await mastersService.getPostingLedgers(ctx.client, ctx.companyId, categories.map((c) => c.ledgerId).filter((x): x is string => !!x))).map((l) => [l.id, l]));
  const options: ExpenseCategoryOption[] = categories.map((c) => {
    const ledger = c.ledgerId ? ledgers.get(c.ledgerId) : undefined;
    const reason = c.ledgerId ? categoryLedgerProblem(ledger) : 'NO_LEDGER';
    return { id: c.id, name: c.name, ledger: ledger ? { id: ledger.id, name: ledger.name } : null, usable: reason === null, reason };
  });
  return {
    recipient: {
      gstin: env.company.gstin,
      stateCode: env.company.stateCode,
      stateHalfLabel: env.company.stateCode && stateKindOf(env.company.stateCode) === 'ut' ? 'UTGST' : 'SGST',
    },
    pricesIncludeTax: true,
    roundOff: { enabled: false, ledgerPresent: !!env.defaults.roundOff.ledger },
    defaultPaymentTermsDays: env.defaults.defaultPaymentTermsDays,
    paidFromLedgers,
    defaultPaidFromLedger: cash ? { id: cash.id, name: cash.name } : null,
    categories: options,
    features: { recurringExpenses: await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, RECURRING_FEATURE) },
  };
}

// ------------------------------------------------------------------ post, void

const VENDOR_BILL_INDEX = 'expenses_vendor_bill_key';
const NARRATION_MAX = 1000;

/**
 * D5: post a draft, all in the request transaction: lock, state and version, validate (blocking refuses with its
 * reason), date and financial year, number, voucher, status. Any failure rolls back everything, including the
 * number. The caller (controller) has already checked `expenses.approve`, the direct-post gate and `confirmed`.
 */
export function post(ctx: ExpensesCtx, id: string, body: { expectedVersion: number }): Promise<{ warnings: ExpenseIssue[] }> {
  return withExpensesErrors(() => postImpl(ctx, id, body));
}

async function postImpl(ctx: ExpensesCtx, id: string, body: { expectedVersion: number }): Promise<{ warnings: ExpenseIssue[] }> {
  const header = await lockExpense(ctx, id);
  assertState(header, 'draft', 'posted', body.expectedVersion);
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);

  const env = await loadEnvironment(ctx);
  const issues = await validateHeader(ctx, header, lines, 'post', env);
  throwFirstBlocking(issues);

  const { financialYear } = await accountingService.assertDocumentDate(ctx, header.date);
  const assigned = await allocateNumber(ctx, header, financialYear);

  const ledgers = await ledgersFor(ctx, header, lines, env);
  const built = voucherFor(header, lines, ledgers);
  const voucher = await accountingService.postVoucher(
    ctx,
    {
      ...built,
      reference: header.vendorBillNumber ?? header.reference,
      referenceDate: header.vendorBillDate,
      narration: header.notes ? header.notes.slice(0, NARRATION_MAX) : null,
      source: { module: 'expenses', type: 'expense', id },
      numbering: { assigned },
    },
    { makerUserId: header.createdBy, approvedBy: ctx.actor.userId },
  );

  // The partial unique index is the race guard for the duplicate vendor bill: two concurrent posts both pass
  // the check above, the second fails here once the first commits. A savepoint lets us read the winner.
  const vendorBillFyId = header.vendorBillDate && header.vendorBillKey ? await financialYearIdOf(ctx, header.vendorBillDate) : null;
  await ctx.client.query('SAVEPOINT expense_post');
  try {
    await repo.markPosted(ctx.client, ctx.companyId, id, {
      number: assigned.number,
      seriesKey: assigned.seriesKey,
      seriesSeq: assigned.seq,
      financialYearId: financialYear.id,
      vendorBillFyId,
      voucherId: voucher.id,
      postedBy: ctx.actor.userId,
      approvedBy: ctx.actor.userId,
    });
    await ctx.client.query('RELEASE SAVEPOINT expense_post');
  } catch (err) {
    const e = err as { code?: string; constraint?: string };
    if (e.code === '23505' && e.constraint === VENDOR_BILL_INDEX) {
      await ctx.client.query('ROLLBACK TO SAVEPOINT expense_post');
      const [winner] = header.vendorBillKey
        ? await repo.findDuplicateBills(ctx.client, ctx.companyId, {
            partyId: header.partyId,
            vendorGstin: header.vendorSnapshotGstin,
            fyId: vendorBillFyId,
            key: header.vendorBillKey,
            excludeId: id,
            statuses: ['posted'],
          })
        : [];
      throw new AppError('EXPENSE_VENDOR_BILL_DUPLICATE', { expenseId: winner?.id ?? '', number: winner?.number ?? header.vendorBillNumber ?? '' }, { cause: err });
    }
    throw err;
  }
  await audit(ctx, 'posted', { ...header, number: assigned.number }, lines.length, { voucherNumber: voucher.number });
  return { warnings: issues.warnings };
}

/**
 * D7: void (cancel) a posted expense. The voucher is voided, the number stays, the vendor bill number is free
 * again, linked receipts stay linked. The caller checked `expenses.delete` and the practice-control gate.
 */
export function voidExpense(ctx: ExpensesCtx, id: string, body: { expectedVersion: number; reason: string }): Promise<{ warnings: ExpenseIssue[] }> {
  return withExpensesErrors(() => voidExpenseImpl(ctx, id, body));
}

async function voidExpenseImpl(ctx: ExpensesCtx, id: string, body: { expectedVersion: number; reason: string }): Promise<{ warnings: ExpenseIssue[] }> {
  const header = await lockExpense(ctx, id);
  assertState(header, 'posted', 'voided', body.expectedVersion);
  if (!header.voucherId) throw new Error(`expense ${id} is posted without a voucher.`);
  const [voucherRef] = await accountingService.getVoucherRefs(ctx.client, ctx.companyId, [header.voucherId]);
  if (!voucherRef) throw new Error(`voucher ${header.voucherId} of expense ${id} is missing.`);
  await accountingService.voidVoucher(ctx, header.voucherId, { expectedVersion: voucherRef.version, reason: body.reason, viaSourceModule: 'expenses' });
  await repo.markVoided(ctx.client, ctx.companyId, id, ctx.actor.userId, body.reason);
  // A review item (T-1504) exists only for an expense that went through review.
  if (await reviewService.getReviewHead(ctx.client, ctx.companyId, REVIEW_TYPE, id)) {
    await reviewService.markVoided(ctx, REVIEW_TYPE as never, id, body.reason);
  }
  const lines = await repo.listLines(ctx.client, ctx.companyId, id);
  await audit(ctx, 'voided', header, lines.length, { reason: body.reason });
  return { warnings: [] };
}

/** T-1602 D1: read-only settlement base figures of payable expenses for banking. See `SettlementBase`. */
export async function listPayablesForSettlement(ctx: ExpensesCtx, filter: SettlementBaseFilter): Promise<SettlementBase[]> {
  return repo.listPayableSettlementBases(ctx.client, ctx.companyId, filter);
}
