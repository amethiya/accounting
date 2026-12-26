import { narrationFor, type Paginated } from '@books/shared';
import { Decimal } from 'decimal.js';

import { withAccountingErrors } from './accounting.errors.js';
import { provisionCompanyDefaults as provisionDefaults } from './accounting.provisioning.js';
import * as reportsRepo from './accounting.reports.repository.js';
import * as repo from './accounting.repository.js';
import {
  addDays,
  assertBalanced,
  assertHeaderShape,
  assertPostableLedgers,
  assertTypeAllowed,
  assertTypeRule,
  financialYearOf,
  isValidIsoDate,
  maxVoucherDate,
  normaliseLines,
  swapSides,
  totalsOf,
  type NormalisedLine,
  type Totals,
} from './accounting.rules.js';
import { YEAR_END_SOURCE_TYPE, assertNotOwnedBySource, runVoucherChangeGuards, runVoucherVoidGuards } from './accounting.sources.js';
import type {
  AccountingCtx,
  AccountingSettings,
  FinancialYear,
  ListVouchersQuery,
  PostOptions,
  VoucherDetail,
  VoucherInput,
  VoucherSnapshot,
  VoucherSummary,
  VoucherVersion,
  VoucherWarning,
} from './accounting.types.js';
import { findClosedYearEndingFrom } from './accounting.year-end.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { checkRequired, type EntryIssues } from '../../common/entry-rules.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as numberingService from '../numbering/numbering.service.js';
import * as settingsService from '../settings/settings.service.js';
import { assertPostingAllowed } from '../subscriptions/subscriptions.entitlements.js';

export { registerVoucherSource, registerVoucherVoidGuard, registerVoucherChangeGuard } from './accounting.sources.js';
export { cashFlow } from './accounting.cash-flow.service.js';
export { registerPeriodicStockValuer, type PeriodicStockValuer, type StockFigure } from './accounting.stock-valuer.js';

/**
 * THE voucher engine (T-0801). `postVoucher` is the only path that puts a
 * voucher into the books (HANDOFF §9.1, §9.10); statement posting, sales,
 * purchase, banking and the review pipeline all call it.
 *
 * Every function runs in the CALLER's transaction through `ctx.client` and
 * never begins, commits or rolls back (D12-1), so an approval that fails here
 * rolls back with it. The service takes no permission decisions (D9): the
 * routes do. Balance is enforced twice: `assertBalanced` here and the deferred
 * database trigger, fired early by `checkBalanceNow` so the error is typed.
 */

// ---------------------------------------------------------------- helpers

interface Environment {
  settings: AccountingSettings;
  startMonth: number;
  today: string;
}

async function environment(ctx: AccountingCtx): Promise<Environment> {
  const settings = await repo.findSettings(ctx.client, ctx.companyId);
  if (!settings) throw new Error('accounting_settings row missing: company was not provisioned.');
  return {
    settings,
    startMonth: await repo.getFyStartMonth(ctx.client, ctx.companyId),
    today: await repo.today(ctx.client),
  };
}

function assertDateOpen(env: Environment, date: string, opts: { afterAudit?: boolean } = {}): void {
  const { auditedThrough, periodLock } = env.settings;
  if (auditedThrough !== null && date <= auditedThrough && !opts.afterAudit) throw new AppError('ACCOUNTING_AUDIT_LOCKED', { lockedThrough: auditedThrough });
  if (periodLock !== null && date <= periodLock) {
    throw new AppError('ACCOUNTING_PERIOD_LOCKED', { lockedThrough: periodLock });
  }
}

function assertDateInRange(env: Environment, date: string): void {
  if (date < env.settings.booksStartDate) {
    throw new AppError('ACCOUNTING_BEFORE_BOOKS_START', { booksStartDate: env.settings.booksStartDate });
  }
  const maxDate = maxVoucherDate(env.today, env.startMonth);
  if (date > maxDate) throw new AppError('ACCOUNTING_DATE_TOO_FAR_AHEAD', { maxDate });
}

function assertVersion(row: repo.VoucherRow, expected: number): void {
  if (row.version !== expected) throw new AppError('ACCOUNTING_VERSION_CONFLICT', { expected, current: row.version });
}

function assertStatus(row: repo.VoucherRow, allowed: repo.VoucherRow['status'], action: string): void {
  if (row.status !== allowed) throw new AppError('ACCOUNTING_VOUCHER_STATE_INVALID', { status: row.status, action });
}

async function lockVoucher(ctx: AccountingCtx, id: string): Promise<repo.VoucherRow> {
  const row = await repo.findVoucher(ctx.client, ctx.companyId, id, true);
  if (!row) throw new AppError('ACCOUNTING_VOUCHER_NOT_FOUND');
  return row;
}

/** Q-ACC-23 A: a voucher with a live reversal can be neither edited nor voided. */
async function assertNotReversed(ctx: AccountingCtx, id: string): Promise<void> {
  if (await repo.findLiveReversal(ctx.client, ctx.companyId, id)) throw new AppError('ACCOUNTING_VOUCHER_REVERSED');
}

function toNormalised(lines: repo.LineRow[]): NormalisedLine[] {
  return lines.map((l) => ({
    ledgerId: l.ledgerId,
    debit: new Decimal(l.debit),
    credit: new Decimal(l.credit),
    narration: l.narration,
    projectId: l.projectId,
    costCentreId: l.costCentreId,
  }));
}

function toDetail(row: repo.VoucherRow, lines: repo.LineRow[]): VoucherDetail {
  const total = lines.reduce((sum, l) => sum.plus(l.debit), new Decimal(0));
  return {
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
    lines: lines.map((l) => ({
      id: l.id,
      lineNo: l.lineNo,
      ledgerId: l.ledgerId,
      debit: l.debit,
      credit: l.credit,
      narration: l.narration,
      projectId: l.projectId,
      costCentreId: l.costCentreId,
    })),
  };
}

function snapshotOf(row: repo.VoucherRow, lines: repo.LineRow[]): VoucherSnapshot {
  return {
    type: row.type,
    status: row.status,
    date: row.date,
    number: row.number,
    narration: row.narration,
    reference: row.reference,
    referenceDate: row.referenceDate,
    sourceModule: row.sourceModule,
    sourceType: row.sourceType,
    sourceId: row.sourceId,
    sourceGroupId: row.sourceGroupId,
    reversesVoucherId: row.reversesVoucherId,
    financialYearId: row.financialYearId,
    lines: lines.map((l) => ({
      lineNo: l.lineNo,
      ledgerId: l.ledgerId,
      debit: l.debit,
      credit: l.credit,
      narration: l.narration,
      projectId: l.projectId,
      costCentreId: l.costCentreId,
    })),
  };
}

async function loadDetail(ctx: AccountingCtx, row: repo.VoucherRow): Promise<VoucherDetail> {
  return toDetail(row, await repo.listCurrentLines(ctx.client, ctx.companyId, row.id));
}

async function audit(
  ctx: AccountingCtx,
  action: string,
  row: repo.VoucherRow,
  total: Decimal,
  extra: Record<string, unknown> = {},
): Promise<void> {
  // Summaries carry type, number, date and total: never line detail (that is the edit log's job).
  await recordOn(
    ctx.client,
    {
      action,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'voucher',
      entityId: row.id,
      summary: { type: row.type, number: row.number, date: row.date, total: total.toFixed(2), ...extra },
    },
    { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId },
  );
}

// ------------------------------------------------------------- validation

interface Prepared {
  lines: NormalisedLine[];
  totals: Totals;
  ledgers: Map<string, mastersService.PostingLedger>;
  fy: FinancialYear;
  warnings: VoucherWarning[];
}

/** M21: a tagged line names an active cost centre of this company. Reversing keeps the original's tag, active or not. */
async function assertCostCentres(ctx: AccountingCtx, lines: NormalisedLine[], allowInactive = false): Promise<void> {
  const ids = [...new Set(lines.flatMap((l) => (l.costCentreId === null ? [] : [l.costCentreId])))];
  if (ids.length === 0) return;
  const usable = new Set(
    (await mastersService.getCostCentresByIds(ctx.client, ctx.companyId, ids)).filter((c) => allowInactive || c.status === 'active').map((c) => c.id),
  );
  const fieldIssues: Record<string, { code: 'NOT_FOUND' }[]> = {};
  lines.forEach((l, i) => {
    if (l.costCentreId !== null && !usable.has(l.costCentreId)) fieldIssues[`lines.${i}.costCentreId`] = [{ code: 'NOT_FOUND' }];
  });
  if (Object.keys(fieldIssues).length > 0) throw new AppError('ACCOUNTING_COST_CENTRE_INVALID', undefined, { fieldIssues });
}

/** T-6502: a hand-written entry left without a narration gets the company's own text. One made by a module has its own words. */
async function withNarration(ctx: AccountingCtx, input: VoucherInput): Promise<VoucherInput> {
  if (input.source || input.narration?.trim()) return input;
  const rules = await settingsService.getEntryRules(ctx.client, ctx.companyId, 'manual_voucher');
  return { ...input, narration: narrationFor(rules, input.narration, { reference: input.reference, date: input.date }) };
}

/** T-6502: what the company asks for on a hand-written entry before it goes into the books. */
async function assertEntryRules(ctx: AccountingCtx, input: Pick<VoucherInput, 'narration' | 'reference'>): Promise<void> {
  const issues: EntryIssues = { blocking: [], warnings: [] };
  checkRequired(await settingsService.getEntryRules(ctx.client, ctx.companyId, 'manual_voucher'), issues, { narration: input.narration ?? null, reference: input.reference ?? null });
  const first = issues.blocking[0];
  if (first) throw new AppError(first.code as 'ENTRY_NARRATION_REQUIRED');
}

/**
 * Validation shared by every write and by the dry run. `full` = what posting
 * requires (balance, type rule, books start, lock). A draft only needs shape,
 * ledgers, the manual-type rule and date sanity: it is work in progress.
 * `dryRun` never writes (it does not create the financial-year row).
 */
async function prepare(
  ctx: AccountingCtx,
  env: Environment,
  input: Pick<VoucherInput, 'type' | 'date' | 'narration' | 'reference' | 'referenceDate' | 'lines' | 'source'>,
  mode: { full: boolean; dryRun: boolean; allowInactiveCentres?: boolean },
): Promise<Prepared> {
  assertHeaderShape(input);
  if (mode.full && !input.source && !mode.allowInactiveCentres) await assertEntryRules(ctx, input);
  const lines = normaliseLines(input.lines);
  const totals = totalsOf(lines);
  if (mode.full) assertBalanced(totals);
  assertTypeAllowed(input.type, input.source !== undefined);

  const ids = [...new Set(lines.map((l) => l.ledgerId))];
  const found = await mastersService.getPostingLedgers(ctx.client, ctx.companyId, ids);
  const ledgers = new Map(found.map((l) => [l.id, l]));
  assertPostableLedgers(lines, ledgers);
  if (mode.full) assertTypeRule(input.type, lines, ledgers);
  await assertCostCentres(ctx, lines, mode.allowInactiveCentres);

  assertDateInRange(env, input.date);
  // A year is closed after its audit, so its transfer entry is let through.
  if (mode.full) assertDateOpen(env, input.date, { afterAudit: input.source?.type === YEAR_END_SOURCE_TYPE });

  const bounds = financialYearOf(input.date, env.startMonth);
  let fy: FinancialYear | null;
  if (mode.dryRun) {
    fy = (await repo.findFinancialYearByStart(ctx.client, ctx.companyId, bounds)) ?? {
      id: '',
      startDate: bounds.startDate,
      endDate: bounds.endDate,
      label: bounds.label,
      token: bounds.token,
      status: 'open',
    };
  } else {
    fy = await repo.ensureFinancialYearRow(ctx.client, ctx.companyId, bounds);
  }
  if (fy.status === 'closed') throw new AppError('ACCOUNTING_FY_CLOSED', { label: fy.label });

  const warnings: VoucherWarning[] = [];
  if (input.date > env.today) warnings.push({ code: 'DATE_IN_FUTURE' });
  if (input.type === 'journal' && lines.some((l) => ledgers.get(l.ledgerId)?.isCashOrBank)) {
    warnings.push({ code: 'JOURNAL_TOUCHES_CASH_BANK' });
  }
  return { lines, totals, ledgers, fy, warnings };
}

async function assertSourceFree(ctx: AccountingCtx, source: VoucherInput['source']): Promise<void> {
  if (!source) return;
  if (await repo.findPostedBySource(ctx.client, ctx.companyId, source.type, source.id)) {
    throw new AppError('ACCOUNTING_SOURCE_ALREADY_POSTED');
  }
}

async function resolveNumber(
  ctx: AccountingCtx,
  type: VoucherInput['type'],
  fy: FinancialYear,
  assigned: NonNullable<VoucherInput['numbering']>['assigned'] | undefined,
): Promise<numberingService.AllocatedNumber> {
  if (assigned) return assigned;
  return numberingService.allocate(ctx.client, {
    companyId: ctx.companyId,
    financialYearId: fy.id,
    fyToken: fy.token,
    seriesKey: `voucher.${type}`,
  });
}

/**
 * T-1201 D11: the date rules every dated document shares (books start, the
 * Q-ACC-22 A maximum, the period lock, a closed financial year), for modules
 * that write dated records of their own (inventory). Returns the financial
 * year of `date`. With `dryRun` it never creates the FY row (a validation
 * must not write); the returned year then carries an empty `id` when the row
 * does not exist yet, exactly like `validateVoucher`.
 */
export async function assertDocumentDate(
  ctx: AccountingCtx,
  date: string,
  opts: { dryRun?: boolean } = {},
): Promise<{ financialYear: FinancialYear }> {
  if (!isValidIsoDate(date)) {
    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { date: [{ code: 'DATE_INVALID' }] } });
  }
  const env = await environment(ctx);
  assertDateInRange(env, date);
  assertDateOpen(env, date);
  const bounds = financialYearOf(date, env.startMonth);
  let fy: FinancialYear;
  if (opts.dryRun) {
    fy = (await repo.findFinancialYearByStart(ctx.client, ctx.companyId, bounds)) ?? {
      id: '',
      startDate: bounds.startDate,
      endDate: bounds.endDate,
      label: bounds.label,
      token: bounds.token,
      status: 'open',
    };
  } else {
    fy = await repo.ensureFinancialYearRow(ctx.client, ctx.companyId, bounds);
  }
  if (fy.status === 'closed') throw new AppError('ACCOUNTING_FY_CLOSED', { label: fy.label });
  return { financialYear: fy };
}

/**
 * T-1203: the date rule for READS of dated state (stock "as of" a date). The date must be on or
 * after the books start and within the Q-ACC-22 A maximum; the period lock and closed years do
 * not apply to a read. `date` omitted means the company's today (or the books start when that is later). Returns the date to use, the
 * company's today and its financial-year start month. Writes nothing.
 */
export async function resolveReadDate(
  ctx: AccountingCtx,
  date: string | undefined,
): Promise<{ date: string; today: string; startMonth: number; booksStartDate: string }> {
  const env = await environment(ctx);
  const resolved = date ?? (env.today < env.settings.booksStartDate ? env.settings.booksStartDate : env.today);
  assertDateInRange(env, resolved);
  return { date: resolved, today: env.today, startMonth: env.startMonth, booksStartDate: env.settings.booksStartDate };
}

/** T-1202: the company's financial-year rows (read-only, oldest first). Rows are created lazily by the first dated write. */
export async function listFinancialYears(ctx: AccountingCtx): Promise<FinancialYear[]> {
  const startMonth = await repo.getFyStartMonth(ctx.client, ctx.companyId);
  return repo.listFinancialYears(ctx.client, ctx.companyId, startMonth);
}

/**
 * T-1302 D10: a ledger's closing balance as of a date, as a signed decimal string (debit positive).
 * Same arithmetic as the ledger-balances report: balance-sheet ledgers carry everything up to the
 * date; income and expense ledgers restart at the financial-year start. Read-only.
 */
export async function getLedgerClosingBalance(ctx: AccountingCtx, ledgerId: string, asOf: string): Promise<string> {
  const [ledger] = await mastersService.listReportLedgers(ctx.client, ctx.companyId, [ledgerId]);
  if (!ledger) throw new AppError('MASTERS_LEDGER_NOT_FOUND');
  const env = await environment(ctx);
  const fy = financialYearOf(asOf, env.startMonth);
  const firstFyStart = financialYearOf(env.settings.booksStartDate, env.startMonth).startDate;
  const sums = (await reportsRepo.sumByLedger(ctx.client, ctx.companyId, { to: asOf, since: fy.startDate, ledgerId })).get(ledgerId);
  const opening = new Decimal(ledger.openingBalance).times(ledger.openingDrCr === 'dr' ? 1 : -1);
  const net = (d: string | undefined, c: string | undefined): Decimal => new Decimal(d ?? '0').minus(c ?? '0');
  if (ledger.nature === 'income' || ledger.nature === 'expense') {
    return (fy.startDate <= firstFyStart ? opening : new Decimal(0)).plus(net(sums?.debitSince, sums?.creditSince)).toFixed(2);
  }
  return opening.plus(net(sums?.debitAll, sums?.creditAll)).toFixed(2);
}

/**
 * T-1607 D1: the posted vouchers with current lines on a ledger, one row per voucher with its signed net on that
 * ledger (debit minus credit; zero nets omitted). Banking reads the bank ledger's book entries here. Read-only.
 */
export type LedgerVoucherNet = repo.LedgerVoucherNet;
export async function listLedgerVoucherNets(
  ctx: AccountingCtx,
  ledgerId: string,
  opts: { to?: string; from?: string; voucherIds?: string[]; limit?: number },
): Promise<LedgerVoucherNet[]> {
  if (opts.voucherIds && opts.voucherIds.length === 0) return [];
  return repo.listLedgerVoucherNets(ctx.client, ctx.companyId, ledgerId, opts);
}

/** T-1202: the company's financial-year start month (1-12), for modules that bucket dates into years. */
export async function getFyStartMonth(ctx: AccountingCtx): Promise<number> {
  return repo.getFyStartMonth(ctx.client, ctx.companyId);
}

/** D12-2: a read-only dry run returning the same errors a post would, plus warnings. */
export async function validateVoucher(ctx: AccountingCtx, raw: VoucherInput): Promise<{ warnings: VoucherWarning[] }> {
  const input = await withNarration(ctx, raw);
  const env = await environment(ctx);
  const prepared = await prepare(ctx, env, input, { full: true, dryRun: true });
  await assertSourceFree(ctx, input.source);
  return { warnings: prepared.warnings };
}

/** T-6504: a memo entry is checked like a draft, and must balance. A locked period does not matter: it is not in the books. */
export async function validateMemo(ctx: AccountingCtx, input: VoucherInput): Promise<void> {
  const prepared = await prepare(ctx, await environment(ctx), input, { full: false, dryRun: true });
  assertBalanced(prepared.totals);
}

// ---------------------------------------------------------------- posting

interface PostNewExtras {
  reversesVoucherId?: string | null;
  event: 'posted' | 'reversed';
  reason?: string | null;
  auditAction: string;
  auditExtra?: Record<string, unknown>;
}

/** What an HTTP caller needs to answer 201 for a new voucher and 200 for an idempotent replay. */
export interface WriteResult {
  voucher: VoucherDetail;
  replayed: boolean;
}

/**
 * D18: serialise same-key requests so the second one sees the first one's
 * committed voucher. Returns the earlier voucher for an identical request,
 * throws on the same key with different content, and `null` for a new key.
 */
async function findReplay(ctx: AccountingCtx, idempotency: VoucherInput['idempotency']): Promise<VoucherDetail | null> {
  if (!idempotency) return null;
  await ctx.client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`voucher-idem:${ctx.companyId}:${idempotency.key}`]);
  const existing = await repo.findVoucherByIdempotencyKey(ctx.client, ctx.companyId, idempotency.key);
  if (!existing) return null;
  if (existing.idempotencyHash !== idempotency.requestHash) throw new AppError('ACCOUNTING_IDEMPOTENCY_MISMATCH');
  return loadDetail(ctx, existing);
}

async function postNew(ctx: AccountingCtx, input: VoucherInput, opts: PostOptions, extras: PostNewExtras): Promise<WriteResult> {
  const replay = await findReplay(ctx, input.idempotency);
  if (replay) return { voucher: replay, replayed: true };
  await assertPostingAllowed(ctx.client, ctx.companyId);

  const env = await environment(ctx);
  const prepared = await prepare(ctx, env, input, { full: true, dryRun: false, allowInactiveCentres: extras.reversesVoucherId != null });
  await assertSourceFree(ctx, input.source);

  return withAccountingErrors(async () => {
    const number = await resolveNumber(ctx, input.type, prepared.fy, input.numbering?.assigned);
    const row = await repo.insertVoucher(ctx.client, {
      companyId: ctx.companyId,
      financialYearId: prepared.fy.id,
      type: input.type,
      status: 'posted',
      date: input.date,
      number: number.number,
      numberSeq: number.seq,
      seriesKey: number.seriesKey,
      narration: input.narration ?? null,
      reference: input.reference ?? null,
      referenceDate: input.referenceDate ?? null,
      sourceModule: input.source?.module ?? 'accounting',
      sourceType: input.source?.type ?? null,
      sourceId: input.source?.id ?? null,
      sourceGroupId: input.source?.groupId ?? null,
      reversesVoucherId: extras.reversesVoucherId ?? null,
      idempotencyKey: input.idempotency?.key ?? null,
      idempotencyHash: input.idempotency?.requestHash ?? null,
      createdBy: opts.makerUserId ?? ctx.actor.userId,
      postedBy: ctx.actor.userId,
      approvedBy: opts.approvedBy ?? null,
    });
    await repo.insertLines(ctx.client, ctx.companyId, row.id, row.version, prepared.lines);
    const lines = await repo.listCurrentLines(ctx.client, ctx.companyId, row.id);
    await repo.insertVersion(ctx.client, {
      companyId: ctx.companyId,
      voucherId: row.id,
      version: row.version,
      event: extras.event,
      snapshot: snapshotOf(row, lines),
      reason: extras.reason ?? null,
      actorId: ctx.actor.userId,
    });
    await repo.checkBalanceNow(ctx.client);
    await audit(ctx, extras.auditAction, row, prepared.totals.debit, extras.auditExtra);
    return { voucher: toDetail(row, lines), replayed: false };
  });
}

/** THE posting path: creates the voucher and puts it straight into the books. */
export async function postVoucher(ctx: AccountingCtx, input: VoucherInput, opts: PostOptions = {}): Promise<VoucherDetail> {
  return (await postVoucherTracked(ctx, input, opts)).voucher;
}

/** `postVoucher` for an HTTP route: also says whether the call was an idempotent replay. */
export async function postVoucherTracked(ctx: AccountingCtx, input: VoucherInput, opts: PostOptions = {}): Promise<WriteResult> {
  return postNew(ctx, await withNarration(ctx, input), opts, { event: 'posted', auditAction: AUDIT_ACTIONS.ACCOUNTING_VOUCHER_POSTED });
}

// ------------------------------------------------------------------ drafts

export async function createDraftVoucher(ctx: AccountingCtx, input: VoucherInput): Promise<VoucherDetail> {
  return (await createDraftVoucherTracked(ctx, input)).voucher;
}

/** `createDraftVoucher` for an HTTP route: honours `input.idempotency` and reports a replay. */
export async function createDraftVoucherTracked(ctx: AccountingCtx, raw: VoucherInput): Promise<WriteResult> {
  const input = await withNarration(ctx, raw);
  const replay = await findReplay(ctx, input.idempotency);
  if (replay) return { voucher: replay, replayed: true };
  const env = await environment(ctx);
  const prepared = await prepare(ctx, env, input, { full: false, dryRun: false });
  return withAccountingErrors(async () => {
    const row = await repo.insertVoucher(ctx.client, {
      companyId: ctx.companyId,
      financialYearId: prepared.fy.id,
      type: input.type,
      status: 'draft',
      date: input.date,
      number: null,
      numberSeq: null,
      seriesKey: null,
      narration: input.narration ?? null,
      reference: input.reference ?? null,
      referenceDate: input.referenceDate ?? null,
      sourceModule: input.source?.module ?? 'accounting',
      sourceType: input.source?.type ?? null,
      sourceId: input.source?.id ?? null,
      sourceGroupId: input.source?.groupId ?? null,
      reversesVoucherId: null,
      idempotencyKey: input.idempotency?.key ?? null,
      idempotencyHash: input.idempotency?.requestHash ?? null,
      createdBy: ctx.actor.userId,
      postedBy: null,
      approvedBy: null,
    });
    await repo.insertLines(ctx.client, ctx.companyId, row.id, row.version, prepared.lines);
    await audit(ctx, AUDIT_ACTIONS.ACCOUNTING_VOUCHER_DRAFTED, row, prepared.totals.debit);
    return { voucher: await loadDetail(ctx, row), replayed: false };
  });
}

/**
 * T-0803 ownership decision: a source-owned voucher belongs to its module in
 * EVERY state, draft included. The HTTP API never accepts a `source`, so a
 * source-owned draft can only come from a module; the three draft operations
 * below refuse it unless the owning module passes `viaSourceModule`. Statement
 * posting never creates drafts at all (it calls `postVoucher` directly).
 */
export async function updateDraftVoucher(
  ctx: AccountingCtx,
  id: string,
  raw: VoucherInput,
  expectedVersion: number,
  opts: { viaSourceModule?: string } = {},
): Promise<VoucherDetail> {
  const current = await lockVoucher(ctx, id);
  assertStatus(current, 'draft', 'edited');
  const input = await withNarration(ctx, raw);
  assertNotOwnedBySource(current.sourceType, opts.viaSourceModule);
  await runVoucherChangeGuards(ctx, id, 'edit');
  assertVersion(current, expectedVersion);
  const env = await environment(ctx);
  const prepared = await prepare(ctx, env, input, { full: false, dryRun: false });
  return withAccountingErrors(async () => {
    const row = await repo.updateVoucherHeader(ctx.client, ctx.companyId, id, {
      type: input.type,
      financialYearId: prepared.fy.id,
      date: input.date,
      narration: input.narration ?? null,
      reference: input.reference ?? null,
      referenceDate: input.referenceDate ?? null,
      updatedBy: ctx.actor.userId,
    });
    await repo.supersedeCurrentLines(ctx.client, ctx.companyId, id);
    await repo.insertLines(ctx.client, ctx.companyId, id, row.version, prepared.lines);
    await audit(ctx, AUDIT_ACTIONS.ACCOUNTING_VOUCHER_DRAFT_UPDATED, row, prepared.totals.debit);
    return loadDetail(ctx, row);
  });
}

export async function postDraftVoucher(
  ctx: AccountingCtx,
  id: string,
  opts: { expectedVersion: number; numbering?: NonNullable<VoucherInput['numbering']>['assigned']; approvedBy?: string; viaSourceModule?: string },
): Promise<VoucherDetail> {
  const current = await lockVoucher(ctx, id);
  assertStatus(current, 'draft', 'posted');
  assertNotOwnedBySource(current.sourceType, opts.viaSourceModule);
  assertVersion(current, opts.expectedVersion);
  await assertPostingAllowed(ctx.client, ctx.companyId);
  const storedLines = await repo.listCurrentLines(ctx.client, ctx.companyId, id);
  const input: VoucherInput = {
    type: current.type,
    date: current.date,
    narration: current.narration,
    reference: current.reference,
    referenceDate: current.referenceDate,
    lines: storedLines.map((l) => ({
      ledgerId: l.ledgerId,
      debit: l.debit,
      credit: l.credit,
      narration: l.narration,
      projectId: l.projectId,
      costCentreId: l.costCentreId,
    })),
    ...(current.sourceType && current.sourceId
      ? { source: { module: current.sourceModule, type: current.sourceType, id: current.sourceId, groupId: current.sourceGroupId } }
      : {}),
  };
  const env = await environment(ctx);
  const prepared = await prepare(ctx, env, input, { full: true, dryRun: false });
  await assertSourceFree(ctx, input.source);
  if (prepared.fy.id !== current.financialYearId) throw new AppError('ACCOUNTING_FY_CHANGE_ON_EDIT');

  return withAccountingErrors(async () => {
    const number = await resolveNumber(ctx, current.type, prepared.fy, opts.numbering);
    const row = await repo.markDraftPosted(ctx.client, ctx.companyId, id, {
      number: number.number,
      numberSeq: number.seq,
      seriesKey: number.seriesKey,
      postedBy: ctx.actor.userId,
      approvedBy: opts.approvedBy ?? null,
    });
    const lines = await repo.listCurrentLines(ctx.client, ctx.companyId, id);
    await repo.insertVersion(ctx.client, {
      companyId: ctx.companyId,
      voucherId: id,
      version: row.version,
      event: 'posted',
      snapshot: snapshotOf(row, lines),
      reason: null,
      actorId: ctx.actor.userId,
    });
    await repo.checkBalanceNow(ctx.client);
    await audit(ctx, AUDIT_ACTIONS.ACCOUNTING_VOUCHER_POSTED, row, prepared.totals.debit);
    return toDetail(row, lines);
  });
}

export async function discardDraftVoucher(
  ctx: AccountingCtx,
  id: string,
  expectedVersion: number,
  opts: { viaSourceModule?: string } = {},
): Promise<VoucherDetail> {
  const current = await lockVoucher(ctx, id);
  assertStatus(current, 'draft', 'discarded');
  assertNotOwnedBySource(current.sourceType, opts.viaSourceModule);
  assertVersion(current, expectedVersion);
  return withAccountingErrors(async () => {
    const row = await repo.markDiscarded(ctx.client, ctx.companyId, id, ctx.actor.userId);
    const detail = await loadDetail(ctx, row);
    await audit(ctx, AUDIT_ACTIONS.ACCOUNTING_VOUCHER_DRAFT_DISCARDED, row, new Decimal(detail.total));
    return detail;
  });
}

// ---------------------------------------------------- edit, void, reverse

/** Q-ACC-03 A: a posted voucher is editable until its period is locked; the edit log keeps every state. */
export async function editPostedVoucher(
  ctx: AccountingCtx,
  id: string,
  raw: VoucherInput,
  opts: { expectedVersion: number; reason?: string },
): Promise<VoucherDetail> {
  const current = await lockVoucher(ctx, id);
  const input = await withNarration(ctx, raw);
  assertStatus(current, 'posted', 'edited');
  assertNotOwnedBySource(current.sourceType, undefined);
  await runVoucherChangeGuards(ctx, id, 'edit');
  assertVersion(current, opts.expectedVersion);
  await assertNotReversed(ctx, id);
  if (input.type !== current.type) {
    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { type: [{ code: 'NOT_ALLOWED' }] } });
  }
  const env = await environment(ctx);
  assertDateOpen(env, current.date);
  const prepared = await prepare(ctx, env, { ...input, ...(current.sourceType ? { source: { module: current.sourceModule, type: current.sourceType, id: current.sourceId ?? '' } } : {}) }, { full: true, dryRun: true });
  const currentFy = await repo.findFinancialYearById(ctx.client, ctx.companyId, current.financialYearId, '');
  if (!currentFy || input.date < currentFy.startDate || input.date > currentFy.endDate) {
    throw new AppError('ACCOUNTING_FY_CHANGE_ON_EDIT');
  }

  return withAccountingErrors(async () => {
    const row = await repo.updateVoucherHeader(ctx.client, ctx.companyId, id, {
      date: input.date,
      narration: input.narration ?? null,
      reference: input.reference ?? null,
      referenceDate: input.referenceDate ?? null,
      updatedBy: ctx.actor.userId,
    });
    await repo.supersedeCurrentLines(ctx.client, ctx.companyId, id);
    await repo.insertLines(ctx.client, ctx.companyId, id, row.version, prepared.lines);
    const lines = await repo.listCurrentLines(ctx.client, ctx.companyId, id);
    await repo.insertVersion(ctx.client, {
      companyId: ctx.companyId,
      voucherId: id,
      version: row.version,
      event: 'edited',
      snapshot: snapshotOf(row, lines),
      reason: opts.reason ?? null,
      actorId: ctx.actor.userId,
    });
    await repo.checkBalanceNow(ctx.client);
    await audit(ctx, AUDIT_ACTIONS.ACCOUNTING_VOUCHER_EDITED, row, prepared.totals.debit);
    return toDetail(row, lines);
  });
}

/** Posted vouchers are never deleted (HANDOFF §9.10): void keeps the row, the number and the lines. */
export async function voidVoucher(
  ctx: AccountingCtx,
  id: string,
  opts: { expectedVersion: number; reason: string; viaSourceModule?: string },
): Promise<VoucherDetail> {
  const current = await lockVoucher(ctx, id);
  assertStatus(current, 'posted', 'voided');
  assertNotOwnedBySource(current.sourceType, opts.viaSourceModule);
  await runVoucherVoidGuards(ctx, current.sourceType, current.sourceId);
  await runVoucherChangeGuards(ctx, id, 'void');
  assertVersion(current, opts.expectedVersion);
  await assertNotReversed(ctx, id);
  const reason = opts.reason.trim();
  if (reason.length === 0) {
    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { reason: [{ code: 'REQUIRED' }] } });
  }
  const env = await environment(ctx);
  assertDateOpen(env, current.date);

  return withAccountingErrors(async () => {
    const row = await repo.markVoided(ctx.client, ctx.companyId, id, ctx.actor.userId, reason);
    const lines = await repo.listCurrentLines(ctx.client, ctx.companyId, id);
    await repo.insertVersion(ctx.client, {
      companyId: ctx.companyId,
      voucherId: id,
      version: row.version,
      event: 'voided',
      snapshot: snapshotOf(row, lines),
      reason,
      actorId: ctx.actor.userId,
    });
    const detail = toDetail(row, lines);
    await audit(ctx, AUDIT_ACTIONS.ACCOUNTING_VOUCHER_VOIDED, row, new Decimal(detail.total), { reason });
    return detail;
  });
}

/**
 * D16: a new posted journal with every side swapped, dated by the caller
 * (it may fall in an open period although the original is locked). The
 * original stays posted and untouched; at most one live reversal per voucher.
 * Returns the NEW voucher.
 */
export async function reverseVoucher(
  ctx: AccountingCtx,
  id: string,
  opts: { expectedVersion: number; date: string; narration?: string; idempotency?: VoucherInput['idempotency'] },
): Promise<VoucherDetail> {
  return (await reverseVoucherTracked(ctx, id, opts)).voucher;
}

/** `reverseVoucher` for an HTTP route: a replay of the same key returns the earlier reversal. */
export async function reverseVoucherTracked(
  ctx: AccountingCtx,
  id: string,
  opts: { expectedVersion: number; date: string; narration?: string; idempotency?: VoucherInput['idempotency'] },
): Promise<WriteResult> {
  // Before every other check: a replay must not fail with "already reversed".
  const replay = await findReplay(ctx, opts.idempotency);
  if (replay) return { voucher: replay, replayed: true };
  const original = await lockVoucher(ctx, id);
  assertStatus(original, 'posted', 'reversed');
  assertNotOwnedBySource(original.sourceType, undefined);
  await runVoucherChangeGuards(ctx, id, 'reverse');
  assertVersion(original, opts.expectedVersion);
  if (!isValidIsoDate(opts.date)) {
    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { date: [{ code: 'DATE_INVALID' }] } });
  }
  if (await repo.findLiveReversal(ctx.client, ctx.companyId, id)) throw new AppError('ACCOUNTING_ALREADY_REVERSED');

  const originalLines = toNormalised(await repo.listCurrentLines(ctx.client, ctx.companyId, id));
  const swapped = swapSides(originalLines);
  return postNew(
    ctx,
    {
      type: 'journal',
      date: opts.date,
      narration: opts.narration ?? `Reversal of ${original.number ?? original.id}`,
      reference: original.number,
      lines: swapped.map((l) => ({
        ledgerId: l.ledgerId,
        debit: l.debit.toFixed(2),
        credit: l.credit.toFixed(2),
        narration: l.narration,
        projectId: l.projectId,
        costCentreId: l.costCentreId,
      })),
      ...(opts.idempotency ? { idempotency: opts.idempotency } : {}),
    },
    {},
    {
      reversesVoucherId: original.id,
      event: 'reversed',
      reason: `Reverses ${original.number ?? original.id}`,
      auditAction: AUDIT_ACTIONS.ACCOUNTING_VOUCHER_REVERSED,
      auditExtra: { reverses: original.number },
    },
  );
}

// ------------------------------------------------------------------ reads

export async function getVoucher(ctx: AccountingCtx, id: string): Promise<VoucherDetail> {
  const row = await repo.findVoucher(ctx.client, ctx.companyId, id);
  if (!row) throw new AppError('ACCOUNTING_VOUCHER_NOT_FOUND');
  return loadDetail(ctx, row);
}

export async function listVouchers(ctx: AccountingCtx, query: ListVouchersQuery): Promise<Paginated<VoucherSummary>> {
  return repo.listVouchers(ctx.client, ctx.companyId, query);
}

export type VoucherRef = repo.VoucherRef;

/** For a source module that lists its own rows with their vouchers (T-0803). Read-only, company-scoped; missing ids are absent. */
export async function getVoucherRefs(client: AccountingCtx['client'], companyId: string, ids: string[]): Promise<VoucherRef[]> {
  return repo.findVoucherRefs(client, companyId, ids);
}

/** M15: whether anything was ever posted (the books start is then fixed), and the voucher numbers already used under `prefix`. */
export async function getImportState(ctx: AccountingCtx, prefix: string): Promise<{ hasVouchers: boolean; usedNumbers: string[] }> {
  return repo.findImportState(ctx.client, ctx.companyId, prefix);
}

/**
 * K3: the first free voucher number for a document that came in with a number of its own. Voucher numbers are unique over
 * all years, voided vouchers included, while a document number brought in from elsewhere may repeat.
 */
export async function freeVoucherNumber(ctx: AccountingCtx, stem: string): Promise<string> {
  let number = stem;
  for (let n = 2; await repo.isNumberUsed(ctx.client, ctx.companyId, number); n += 1) number = `${stem}~${n}`;
  return number;
}

/** M15: each ledger's posted movement (debit less credit) before `date`, optionally only from `since` on. Read-only. */
export async function getLedgerNetsBefore(ctx: AccountingCtx, date: string, since: string | null = null): Promise<Map<string, string>> {
  return repo.sumLedgersBefore(ctx.client, ctx.companyId, date, since);
}

export type ExportVoucher = repo.ExportVoucherRow;

/** M15: the posted vouchers of a period with their lines, oldest first, at most `limit`. Read-only. */
export async function listVouchersForExport(ctx: AccountingCtx, q: { from: string; to: string; limit: number }): Promise<ExportVoucher[]> {
  return repo.listVouchersForExport(ctx.client, ctx.companyId, q);
}

export async function getVoucherHistory(ctx: AccountingCtx, id: string): Promise<VoucherVersion[]> {
  const row = await repo.findVoucher(ctx.client, ctx.companyId, id);
  if (!row) throw new AppError('ACCOUNTING_VOUCHER_NOT_FOUND');
  return repo.listVersions(ctx.client, ctx.companyId, id);
}

// --------------------------------------------------------------- settings

export async function getSettings(ctx: AccountingCtx): Promise<AccountingSettings> {
  const settings = await repo.findSettings(ctx.client, ctx.companyId);
  if (!settings) throw new Error('accounting_settings row missing: company was not provisioned.');
  return settings;
}

/** Holds the books' settings row: voucher writes read it, so they wait for this transaction and then see what it changed. */
export async function holdBooks(ctx: AccountingCtx): Promise<void> {
  await repo.findSettings(ctx.client, ctx.companyId, true);
}

/** Changeable only while the company has no posted voucher (D7, BKA07). */
export async function setBooksStart(ctx: AccountingCtx, date: string): Promise<AccountingSettings> {
  if (!isValidIsoDate(date)) {
    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { booksStartDate: [{ code: 'DATE_INVALID' }] } });
  }
  const before = await repo.findSettings(ctx.client, ctx.companyId, true);
  if (!before) throw new Error('accounting_settings row missing: company was not provisioned.');
  if (before.booksStartDate === date) return before;
  await withAccountingErrors(() => repo.updateBooksStart(ctx.client, ctx.companyId, date, ctx.actor.userId));
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.ACCOUNTING_BOOKS_START_CHANGED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'accounting_settings',
      entityId: ctx.companyId,
      summary: { from: before.booksStartDate, to: date },
    },
    { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId },
  );
  return { ...before, booksStartDate: date };
}

/** D7: the one period lock. `expectedLockedThrough` is an optimistic check against a concurrent change. */
export async function setPeriodLock(
  ctx: AccountingCtx,
  input: { lockedThrough: string | null; expectedLockedThrough: string | null },
): Promise<AccountingSettings> {
  if (input.lockedThrough !== null && !isValidIsoDate(input.lockedThrough)) {
    throw new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { lockedThrough: [{ code: 'DATE_INVALID' }] } });
  }
  const before = await repo.findSettings(ctx.client, ctx.companyId, true);
  if (!before) throw new Error('accounting_settings row missing: company was not provisioned.');
  if (before.periodLock !== input.expectedLockedThrough) {
    throw new AppError('ACCOUNTING_LOCK_CHANGED', before.periodLock ? { current: before.periodLock } : undefined);
  }
  if (input.lockedThrough !== null && input.lockedThrough > (await repo.today(ctx.client))) {
    throw new AppError('ACCOUNTING_LOCK_IN_FUTURE');
  }
  // T-2002: the lock never drops below a closed year (voiding is not date-guarded by the year itself). Reopen the year instead.
  const closedYear = await findClosedYearEndingFrom(ctx.client, ctx.companyId, input.lockedThrough === null ? '0001-01-01' : addDays(input.lockedThrough, 1));
  if (closedYear) throw new AppError('ACCOUNTING_FY_CLOSED', { label: closedYear.label });
  await repo.updateLockedThrough(ctx.client, ctx.companyId, input.lockedThrough, ctx.actor.userId);
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.ACCOUNTING_PERIOD_LOCK_CHANGED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'accounting_settings',
      entityId: ctx.companyId,
      summary: { from: before.periodLock, to: input.lockedThrough },
    },
    { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId },
  );
  return { ...before, periodLock: input.lockedThrough, lockedThrough: [input.lockedThrough, before.auditedThrough].filter((d) => d !== null).sort().at(-1) ?? null };
}

// ------------------------------------------------ public reads for banking (T-4202 D5)

/** A voucher with its current lines, for the settle-on-account feature. `forUpdate` takes the same row lock as `lockVoucher`. */
export type SettleableVoucher = repo.SettleableVoucherRow;

export async function getVoucherForSettlement(ctx: AccountingCtx, voucherId: string, opts: { forUpdate?: boolean } = {}): Promise<SettleableVoucher | null> {
  return repo.findSettleableVoucher(ctx.client, ctx.companyId, voucherId, opts.forUpdate === true);
}

/**
 * Posted, non-reversed receipt/payment/journal vouchers entered by hand or posted by the statement engine
 * (`source_type` null or `statement_txn`) that have a current line on one of `ledgerIds`.
 */
export async function listSettleableVouchers(
  ctx: AccountingCtx,
  filter: { ledgerIds: string[]; from?: string; to?: string; voucherIds?: string[] },
): Promise<SettleableVoucher[]> {
  return repo.listSettleableVouchers(ctx.client, ctx.companyId, filter);
}

// ------------------------------------------------------------ provisioning

/** Called by tenancy right after Masters provisioning, in the same widened session. */
export const provisionCompanyDefaults = provisionDefaults;
export { peekLedgerDefaults, resolveLedgerDefaults, type LedgerDefaultRef } from './accounting.ledger-defaults.js';

/** T-5803: net sales of several companies for a range. The caller has already checked that the user may reach each of them. */
export async function salesByCompany(client: AccountingCtx['client'], companyIds: string[], from: string, to: string): Promise<Map<string, string>> {
  return reportsRepo.salesByCompany(client, companyIds, from, to);
}

/**
 * T-1907: Σ debit and Σ credit of posted vouchers dated in [from, to] on the given ledgers, in one grouped query.
 * A ledger with no movement is absent from the result. Company-scoped through `ctx`.
 */
export async function getLedgerMovements(
  ctx: Pick<AccountingCtx, 'client' | 'companyId'>,
  ledgerIds: readonly string[],
  from: string,
  to: string,
  withoutVoucherIds: readonly string[] = [],
): Promise<reportsRepo.LedgerMovement[]> {
  return reportsRepo.movementForLedgers(ctx.client, ctx.companyId, ledgerIds, { from, to }, withoutVoucherIds);
}
