import {
  tdsPayeeClassOf,
  tdsTaxOn,
  TDS_FIRST_DATE,
  type CancelTdsBody,
  type CreateTdsDepositBody,
  type CreateTdsEntryBody,
  type SetTdsChallanBody,
  type SetTdsPartySectionBody,
  type TdsDepositView,
  type TdsEntryResult,
  type TdsExclusionBody,
  type TdsExclusionParams,
  type TdsKind,
  type TdsSettingsView,
  type UpdateTdsSettingsBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import { randomUUID } from 'node:crypto';

import * as read from './tds.read.service.js';
import * as repo from './tds.repository.js';
import type { TdsCtx } from './tds.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import type { AccountingCtx, VoucherInput } from '../accounting/accounting.types.js';
import { recordOn } from '../audit/audit.service.js';
import * as onAccount from '../banking/banking.on-account.service.js';
import * as settlements from '../banking/banking.settlement.service.js';
import { todayIst } from '../gst/gst.rules.service.js';
import * as masters from '../masters/masters.service.js';
import * as reviewService from '../review/review.service.js';

/**
 * T-4901 (M13) - the write side. Recording tax makes one journal (party against TDS or TCS Payable); paying it makes one
 * payment voucher. Both are ordinary manual vouchers written by the accounting service, so the company's review rules
 * apply to them unchanged. Every write takes the company's tds lock first. Nothing here files with the government.
 */

const ZERO = new Decimal(0);
const VOUCHER = 'manual_voucher' as const;

const acctOf = (ctx: TdsCtx): AccountingCtx => ({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor });
const policyOf = (ctx: TdsCtx): reviewService.PolicyCtx => ({ client: ctx.client, companyId: ctx.companyId, via: ctx.via });

async function audit(ctx: TdsCtx, action: (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS], entityType: string, entityId: string, summary: Record<string, unknown>): Promise<void> {
  await recordOn(ctx.client, { action, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType, entityId, summary }, ctx.actor);
}

// ---------------------------------------------------------------- settings, party sections, exclusions

export async function getSettings(ctx: TdsCtx): Promise<TdsSettingsView> {
  return (await repo.findSettings(ctx.client, ctx.companyId)) ?? { tan: null, responsibleName: null, responsibleDesignation: null, version: 0 };
}

export async function updateSettings(ctx: TdsCtx, body: UpdateTdsSettingsBody): Promise<TdsSettingsView> {
  await repo.lockCompany(ctx.client, ctx.companyId);
  const before = await getSettings(ctx);
  if (before.version !== body.expectedVersion) throw new AppError('TDS_SETTINGS_VERSION_CONFLICT');
  const { expectedVersion: _v, ...values } = body;
  const changed = (['tan', 'responsibleName', 'responsibleDesignation'] as const).filter((k) => before[k] !== values[k]);
  if (changed.length === 0) return before;
  await repo.saveSettings(ctx.client, ctx.companyId, ctx.actor.userId, values);
  await audit(ctx, AUDIT_ACTIONS.TDS_SETTINGS_UPDATED, 'tds_settings', ctx.companyId, { fields: changed });
  return getSettings(ctx);
}

/** Contract work has one code for individuals and HUFs and another for the rest; the PAN decides when there is one. */
function assertPayeeClass(payeeClass: 'any' | 'individual_huf' | 'other', pan: string | null): void {
  const actual = tdsPayeeClassOf(pan);
  if (payeeClass !== 'any' && actual !== null && actual !== payeeClass) throw new AppError('TDS_SECTION_PAYEE_MISMATCH');
}

export async function setPartySection(ctx: TdsCtx, partyId: string, body: SetTdsPartySectionBody): Promise<void> {
  await repo.lockCompany(ctx.client, ctx.companyId);
  const [party] = await masters.getPartyTaxIdentities(ctx.client, ctx.companyId, [partyId]);
  if (!party) throw new AppError('TDS_PARTY_INVALID');
  if (body.sectionCode !== null) {
    const section = (await read.sectionsOn(ctx, latest(todayIst(), TDS_FIRST_DATE))).get(body.sectionCode);
    if (!section || section.kind !== body.kind) throw new AppError('TDS_SECTION_INVALID');
    assertPayeeClass(section.payeeClass, party.pan);
  }
  const before = (await repo.listPartySections(ctx.client, ctx.companyId, body.kind)).get(partyId) ?? null;
  if (before === body.sectionCode) return;
  await repo.setPartySection(ctx.client, ctx.companyId, ctx.actor.userId, partyId, body.kind, body.sectionCode);
  await audit(ctx, AUDIT_ACTIONS.TDS_PARTY_SECTION_SET, 'tds_party', partyId, { kind: body.kind, before, after: body.sectionCode });
}

export async function exclude(ctx: TdsCtx, body: TdsExclusionBody): Promise<void> {
  await repo.lockCompany(ctx.client, ctx.companyId);
  if (!read.isDocumentOf(body.kind, body.sourceType) || !(await read.findDocument(ctx, body.sourceType, body.sourceId))) throw new AppError('TDS_SOURCE_INVALID');
  if (await hasLiveEntry(ctx, body.sourceId)) throw new AppError('TDS_SOURCE_HAS_ENTRY');
  const { kind, sourceType, sourceId, reason } = body;
  if (!(await repo.insertExclusion(ctx.client, ctx.companyId, ctx.actor.userId, kind, { sourceType, sourceId, reason, note: body.note || null }))) return;
  await audit(ctx, AUDIT_ACTIONS.TDS_DOCUMENT_EXCLUDED, 'tds_document', sourceId, { kind, sourceType, reason });
}

export async function include(ctx: TdsCtx, p: TdsExclusionParams): Promise<void> {
  await repo.lockCompany(ctx.client, ctx.companyId);
  if (!(await repo.deleteExclusion(ctx.client, ctx.companyId, p.kind, p.sourceType, p.sourceId))) return;
  await audit(ctx, AUDIT_ACTIONS.TDS_DOCUMENT_INCLUDED, 'tds_document', p.sourceId, { kind: p.kind, sourceType: p.sourceType });
}

// ---------------------------------------------------------------- shared checks

const latest = (a: string, b: string): string => (a > b ? a : b);

function assertVoucherRights(ctx: TdsCtx, post: boolean): void {
  if (!ctx.permissions.has('accounting.create')) throw new AppError('TDS_ACCOUNTING_PERMISSION');
  if (post && !ctx.permissions.has('accounting.approve')) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'accounting.approve' });
}

async function writeVoucher(ctx: TdsCtx, input: VoucherInput, post: boolean): Promise<string> {
  const acctx = acctOf(ctx);
  if (post) {
    await reviewService.assertDirectPostAllowed(policyOf(ctx), VOUCHER);
    return (await accountingService.postVoucher(acctx, input, { approvedBy: ctx.actor.userId })).id;
  }
  // A draft skips the period check, so a locked month is refused here instead of at approval.
  await accountingService.assertDocumentDate(acctx, input.date, { dryRun: true });
  return (await accountingService.createDraftVoucher(acctx, input)).id;
}

/** Takes the entry's or deposit's voucher out of the books: a draft is discarded, a posted one is voided. */
async function cancelVoucher(ctx: TdsCtx, v: { id: string; status: string; version: number }, reason: string): Promise<void> {
  const acctx = acctOf(ctx);
  if (v.status === 'draft') {
    if (!ctx.permissions.has('accounting.edit')) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'accounting.edit' });
    // Under review, the reviewer decides (the same rule the voucher screens apply).
    if (await reviewService.getReviewHead(ctx.client, ctx.companyId, VOUCHER, v.id)) throw new AppError('REVIEW_USE_REVIEW_ACTION');
    await accountingService.discardDraftVoucher(acctx, v.id, v.version);
    return;
  }
  if (!ctx.permissions.has('accounting.delete')) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'accounting.delete' });
  await reviewService.assertPostedChangeAllowed(policyOf(ctx), VOUCHER);
  await accountingService.voidVoucher(acctx, v.id, { expectedVersion: v.version, reason });
  await reviewService.markVoided(ctx, VOUCHER, v.id, reason);
}

async function loadEntry(ctx: TdsCtx, id: string): Promise<read.LoadedEntry> {
  const [entry] = await read.loadEntries(ctx, await repo.listEntries(ctx.client, ctx.companyId, { ids: [id] }));
  if (!entry) throw new AppError('TDS_ENTRY_NOT_FOUND');
  return entry;
}

async function loadDeposit(ctx: TdsCtx, id: string): Promise<read.LoadedDeposit> {
  const [deposit] = await read.loadDeposits(ctx, await repo.listDeposits(ctx.client, ctx.companyId, { ids: [id] }));
  if (!deposit) throw new AppError('TDS_DEPOSIT_NOT_FOUND');
  return deposit;
}

/** Live tax recorded on one document (used here and by the void guard). */
async function liveEntriesOn(ctx: TdsCtx, sourceId: string): Promise<read.LoadedEntry[]> {
  // An impossible date range leaves only the document's own entries.
  const none = { from: '9999-01-01', to: '9999-01-01', sourceIds: [sourceId] };
  const rows = [...(await repo.listEntries(ctx.client, ctx.companyId, { kind: 'tds', ...none })), ...(await repo.listEntries(ctx.client, ctx.companyId, { kind: 'tcs', ...none }))];
  return (await read.loadEntries(ctx, rows)).filter((e) => e.view.state !== 'cancelled');
}

export async function hasLiveEntry(ctx: TdsCtx, sourceId: string): Promise<boolean> {
  return (await liveEntriesOn(ctx, sourceId)).length > 0;
}

// ---------------------------------------------------------------- matching a deduction to its bill

/** Sets a posted deduction against the bill it was made from, so the bill shows only what is left to pay. */
async function matchToBill(ctx: TdsCtx, entry: read.LoadedEntry): Promise<boolean> {
  if (entry.kind !== 'tds' || entry.sourceId === null || entry.sourceType === 'manual' || entry.sourceType === 'sales_invoice') return false;
  if (entry.voucherStatus !== 'posted' || !ctx.permissions.has('banking.edit') || (await onAccount.postedChangeBlocked(ctx, 'payment'))) return false;
  const current = await onAccount.getVoucherSettlements(ctx, entry.voucherId);
  if (current.settlements.length > 0) return true;
  const [bill] = await settlements.getSettlements(ctx, entry.sourceType, [entry.sourceId]);
  const amount = Decimal.min(entry.tax, bill?.balance ?? 0);
  if (!amount.gt(0)) return false;
  await onAccount.putVoucherSettlements(ctx, entry.voucherId, {
    token: current.token,
    allocations: [{ targetType: entry.sourceType, targetId: entry.sourceId, amount: amount.toFixed(2) }],
  });
  return true;
}

export async function matchEntry(ctx: TdsCtx, id: string): Promise<TdsEntryResult> {
  await repo.lockCompany(ctx.client, ctx.companyId);
  const entry = await loadEntry(ctx, id);
  const matchedToBill = await matchToBill(ctx, entry);
  return { entry: matchedToBill ? { ...entry.view, unmatched: false } : entry.view, matchedToBill };
}

// ---------------------------------------------------------------- entries

const PAYABLE: Record<TdsKind, 'tds_payable' | 'tcs_payable'> = { tds: 'tds_payable', tcs: 'tcs_payable' };

export async function createEntry(ctx: TdsCtx, body: CreateTdsEntryBody): Promise<TdsEntryResult> {
  assertVoucherRights(ctx, body.post);
  await repo.lockCompany(ctx.client, ctx.companyId);
  const [again] = await repo.listEntries(ctx.client, ctx.companyId, { clientRef: body.clientRef });
  if (again) return { entry: (await loadEntry(ctx, again.id)).view, matchedToBill: false };

  const today = todayIst();
  if (body.deductionDate < TDS_FIRST_DATE || body.deductionDate > today) throw new AppError('TDS_DATE_INVALID', { from: TDS_FIRST_DATE });
  const section = (await read.sectionsOn(ctx, body.deductionDate)).get(body.sectionCode);
  if (!section || section.kind !== body.kind) throw new AppError('TDS_SECTION_INVALID');
  const [party] = await masters.getPartyTaxIdentities(ctx.client, ctx.companyId, [body.partyId]);
  if (!party?.active || !party.ledgerId) throw new AppError('TDS_PARTY_INVALID');
  assertPayeeClass(section.payeeClass, party.pan);

  let source: read.TdsDocument | null = null;
  if (body.sourceType !== 'manual') {
    source = read.isDocumentOf(body.kind, body.sourceType) ? await read.findDocument(ctx, body.sourceType, body.sourceId!) : null;
    if (!source || source.partyId !== party.partyId) throw new AppError('TDS_SOURCE_INVALID');
    if (body.deductionDate < source.date) throw new AppError('TDS_DATE_INVALID', { from: source.date });
    const recorded = (await liveEntriesOn(ctx, source.id)).filter((e) => e.kind === body.kind).reduce((a, e) => a.plus(e.base), ZERO);
    const remaining = Decimal.max(ZERO, new Decimal(source.amount).minus(recorded));
    if (new Decimal(body.base).gt(remaining)) throw new AppError('TDS_BASE_EXCEEDS_DOCUMENT', { remaining: remaining.toFixed(2) });
  }

  let { rate, reason } = read.rateFor(section, party.pan);
  if (body.certificate) {
    // A certificate can only lower the section's own rate, and is worthless without a PAN (section 397(2)).
    if (reason === 'no_pan' || !new Decimal(body.certificate.rate).lt(section.rate)) {
      throw new AppError('TDS_CERTIFICATE_RATE_INVALID', { rate: new Decimal(section.rate).toString() });
    }
    rate = new Decimal(body.certificate.rate).toFixed(4);
    reason = 'lower_certificate';
  }
  const base = new Decimal(body.base).toFixed(2);
  const tax = tdsTaxOn(base, rate);
  if (!new Decimal(tax).gt(0)) throw new AppError('TDS_TAX_ZERO');

  const payableKey = PAYABLE[body.kind];
  const payable = (await accountingService.resolveLedgerDefaults(acctOf(ctx), [payableKey]))[payableKey];
  const label = body.kind === 'tds' ? 'TDS deducted' : 'TCS collected';
  const voucherId = await writeVoucher(
    ctx,
    {
      type: 'journal',
      date: body.deductionDate,
      narration: `${label}: ${section.name} (${section.code}) at ${new Decimal(rate).toString()}% on ${base}${source?.number ? `, ${source.number}` : ''}`,
      reference: source?.number ?? null,
      lines: [
        { ledgerId: party.ledgerId, debit: tax, credit: '0.00' },
        { ledgerId: payable.id, debit: '0.00', credit: tax },
      ],
    },
    body.post,
  );
  const id = randomUUID();
  await repo.insertEntry(ctx.client, ctx.companyId, ctx.actor.userId, {
    id,
    kind: body.kind,
    partyId: party.partyId,
    partyName: party.name,
    pan: tdsPayeeClassOf(party.pan) === null ? null : party.pan,
    sectionCode: section.code,
    sourceType: body.sourceType,
    sourceId: source?.id ?? null,
    sourceNumber: source?.number ?? null,
    deductionDate: body.deductionDate,
    base,
    rate,
    rateReason: reason,
    certificateNumber: body.certificate?.number ?? null,
    tax,
    note: body.note || null,
    voucherId,
    clientRef: body.clientRef,
  });
  if (source) await repo.deleteExclusion(ctx.client, ctx.companyId, body.kind, source.sourceType, source.id);
  await audit(ctx, AUDIT_ACTIONS.TDS_ENTRY_RECORDED, 'tds_entry', id, {
    kind: body.kind, partyId: party.partyId, sectionCode: section.code, base, rate, rateReason: reason, tax, voucherId, posted: body.post,
  });
  const entry = await loadEntry(ctx, id);
  const matchedToBill = await matchToBill(ctx, entry);
  return { entry: matchedToBill ? { ...entry.view, unmatched: false } : entry.view, matchedToBill };
}

export async function cancelEntry(ctx: TdsCtx, id: string, body: CancelTdsBody): Promise<TdsEntryResult> {
  await repo.lockCompany(ctx.client, ctx.companyId);
  const entry = await loadEntry(ctx, id);
  if (entry.view.state === 'depositing' || entry.view.state === 'deposited') throw new AppError('TDS_ENTRY_IN_DEPOSIT');
  if (entry.view.state === 'cancelled') throw new AppError('TDS_ENTRY_STATE_INVALID', { state: entry.view.state });
  if (entry.voucherStatus === 'posted') {
    const current = await onAccount.getVoucherSettlements(ctx, entry.voucherId);
    if (current.settlements.length > 0) {
      if (!ctx.permissions.has('banking.edit')) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'banking.edit' });
      await reviewService.assertPostedChangeAllowed(policyOf(ctx), await onAccount.settlementDocType(ctx, entry.voucherId));
      await onAccount.putVoucherSettlements(ctx, entry.voucherId, { token: current.token, allocations: [] });
    }
  }
  await cancelVoucher(ctx, { id: entry.voucherId, status: entry.voucherStatus, version: entry.voucherVersion }, body.reason);
  await audit(ctx, AUDIT_ACTIONS.TDS_ENTRY_CANCELLED, 'tds_entry', id, { kind: entry.kind, tax: entry.tax, voucherId: entry.voucherId, reason: body.reason });
  return { entry: (await loadEntry(ctx, id)).view, matchedToBill: false };
}

// ---------------------------------------------------------------- deposits

async function depositView(ctx: TdsCtx, id: string): Promise<TdsDepositView> {
  return (await read.depositViews(ctx, [await loadDeposit(ctx, id)]))[0]!;
}

export async function createDeposit(ctx: TdsCtx, body: CreateTdsDepositBody): Promise<TdsDepositView> {
  assertVoucherRights(ctx, body.post);
  await repo.lockCompany(ctx.client, ctx.companyId);
  const [again] = await repo.listDeposits(ctx.client, ctx.companyId, { clientRef: body.clientRef });
  if (again) return depositView(ctx, again.id);

  const ids = [...new Set(body.entryIds)];
  const entries = await read.loadEntries(ctx, await repo.listEntries(ctx.client, ctx.companyId, { ids }));
  const usable = entries.filter((e) => e.kind === body.kind && e.view.state === 'recorded');
  if (usable.length !== ids.length) throw new AppError('TDS_DEPOSIT_ENTRIES_INVALID', { count: ids.length - usable.length });
  const from = usable.reduce((a, e) => latest(a, e.deductionDate), TDS_FIRST_DATE);
  if (body.depositDate < from || body.depositDate > todayIst()) throw new AppError('TDS_DEPOSIT_DATE_INVALID', { from });
  const bank = (await masters.listCashBankLedgers(ctx.client, ctx.companyId)).find((l) => l.id === body.bankLedgerId);
  if (!bank) throw new AppError('TDS_BANK_LEDGER_INVALID');

  const tax = usable.reduce((a, e) => a.plus(e.tax), ZERO);
  const interest = new Decimal(body.interest);
  const fee = new Decimal(body.fee);
  const extra = interest.plus(fee);
  const payableKey = PAYABLE[body.kind];
  const refs = await accountingService.resolveLedgerDefaults(acctOf(ctx), extra.gt(0) ? [payableKey, 'tds_interest'] : [payableKey]);
  const voucherId = await writeVoucher(
    ctx,
    {
      type: 'payment',
      date: body.depositDate,
      narration: `${body.kind.toUpperCase()} paid to the government (${usable.length} ${usable.length === 1 ? 'entry' : 'entries'})`,
      reference: body.challanSerial ?? null,
      lines: [
        { ledgerId: refs[payableKey].id, debit: tax.toFixed(2), credit: '0.00' },
        ...(extra.gt(0) ? [{ ledgerId: refs.tds_interest.id, debit: extra.toFixed(2), credit: '0.00' }] : []),
        { ledgerId: bank.id, debit: '0.00', credit: tax.plus(extra).toFixed(2) },
      ],
    },
    body.post,
  );
  const id = randomUUID();
  await repo.insertDeposit(ctx.client, ctx.companyId, ctx.actor.userId, {
    id,
    kind: body.kind,
    depositDate: body.depositDate,
    tax: tax.toFixed(2),
    interest: interest.toFixed(2),
    fee: fee.toFixed(2),
    bankLedgerId: bank.id,
    bsrCode: body.bsrCode ?? null,
    challanSerial: body.challanSerial ?? null,
    voucherId,
    entryIds: ids,
    clientRef: body.clientRef,
  });
  await audit(ctx, AUDIT_ACTIONS.TDS_DEPOSIT_RECORDED, 'tds_deposit', id, {
    kind: body.kind, tax: tax.toFixed(2), interest: interest.toFixed(2), fee: fee.toFixed(2), entries: ids.length, voucherId, posted: body.post,
  });
  return depositView(ctx, id);
}

export async function setChallan(ctx: TdsCtx, id: string, body: SetTdsChallanBody): Promise<TdsDepositView> {
  await repo.lockCompany(ctx.client, ctx.companyId);
  const deposit = await loadDeposit(ctx, id);
  if (deposit.state === 'cancelled') throw new AppError('TDS_DEPOSIT_STATE_INVALID');
  await repo.setChallan(ctx.client, ctx.companyId, ctx.actor.userId, id, body.bsrCode, body.challanSerial);
  await audit(ctx, AUDIT_ACTIONS.TDS_DEPOSIT_CHALLAN_SET, 'tds_deposit', id, {
    before: { bsrCode: deposit.bsrCode, challanSerial: deposit.challanSerial }, after: { bsrCode: body.bsrCode, challanSerial: body.challanSerial },
  });
  return depositView(ctx, id);
}

export async function cancelDeposit(ctx: TdsCtx, id: string, body: CancelTdsBody): Promise<TdsDepositView> {
  await repo.lockCompany(ctx.client, ctx.companyId);
  const deposit = await loadDeposit(ctx, id);
  if (deposit.state === 'cancelled') throw new AppError('TDS_DEPOSIT_STATE_INVALID');
  await cancelVoucher(ctx, { id: deposit.voucherId, status: deposit.state === 'draft' ? 'draft' : 'posted', version: deposit.voucherVersion }, body.reason);
  await audit(ctx, AUDIT_ACTIONS.TDS_DEPOSIT_CANCELLED, 'tds_deposit', id, { kind: deposit.kind, tax: deposit.tax, voucherId: deposit.voucherId, reason: body.reason });
  return depositView(ctx, id);
}

