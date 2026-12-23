import { fxLineAmount } from '@books/shared';
import type {
  FxDocumentBody,
  FxDocumentDetail,
  FxDocumentListQuery,
  FxDocumentView,
  FxExports,
  FxGains,
  FxKind,
  FxOutstanding,
  FxPeriodQuery,
  FxRateBody,
  FxRateListQuery,
  FxRateOn,
  FxRateOnQuery,
  FxRateView,
  FxRevaluationBody,
  FxRevaluationList,
  FxSettlementBody,
  FxShippingBody,
  FxValuedRow,
  LutBody,
  LutList,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './multicurrency.repository.js';
import { foreignOpen, foreignTax, inrPrice, revalue, settle } from './multicurrency.rules.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { assertMayPost, assertMayVoid, assertRecordVersion, assertState, auditModule, fieldError, found, insertRow, lockOn, money, undoVoucher, updateRow, voucherLines, type ModuleCtx, type PostingLine } from '../../common/module-kit.js';
import { addDays } from '../accounting/accounting.rules.js';
import * as accounting from '../accounting/accounting.service.js';
import { getVoucherSettlements, putVoucherSettlements } from '../banking/banking.on-account.service.js';
import { getSettlements } from '../banking/banking.settlement.service.js';
import * as masters from '../masters/masters.service.js';
import * as bills from '../purchase/purchase.bills.service.js';
import * as purchaseDocuments from '../purchase/purchase.documents.service.js';
import { openItemsAsOf } from '../reports/reports.outstanding.service.js';
import * as reviewService from '../review/review.service.js';
import * as salesDocuments from '../sales/sales.documents.service.js';
import * as invoices from '../sales/sales.invoices.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * Foreign currency. A foreign invoice or bill is made and posted by the sales or purchase service in rupees, at the rate
 * of its own date, so tax, stock and the party's balance are the ones every document has. This module keeps the other
 * currency's side of it, posts each payment at the day's rate with the exchange difference, and values what is unpaid
 * at a period end (an entry that turns itself round the next day).
 */
const MODULE = 'multicurrency';
const SETTLEMENT = 'fx_settlement';
accounting.registerVoucherSource(SETTLEMENT, { ownerModule: MODULE });
accounting.registerVoucherSource('fx_revaluation', { ownerModule: MODULE });
accounting.registerVoucherSource('fx_revaluation_reversal', { ownerModule: MODULE });

const ABROAD = '96';
const REVIEW_TYPE = { invoice: 'sales_invoice', bill: 'purchase_bill' } as const;
const changedBy = (ctx: ModuleCtx) => ({ updated_by: ctx.actor.userId });
const madeBy = (ctx: ModuleCtx) => ({ created_by: ctx.actor.userId, updated_by: ctx.actor.userId });
const today = async (ctx: ModuleCtx): Promise<string> => (await accounting.resolveReadDate(ctx, undefined)).today;
const sum = (values: Decimal.Value[]): string => money(values.reduce<Decimal>((s, v) => s.plus(v), new Decimal(0)));

// ------------------------------------------------------------------ rates and letters of undertaking

export const listRates = (ctx: ModuleCtx, query: FxRateListQuery) => repo.listRates(ctx, query);
export async function rateOn(ctx: ModuleCtx, { currency, onDate }: FxRateOnQuery): Promise<FxRateOn> {
  const r = (await repo.ratesOn(ctx, onDate)).get(currency);
  return { rate: r?.rate ?? null, onDate: r?.onDate ?? null };
}
/** One rate for a currency and day: saving again replaces it, unless a written value rests on it. */
export async function saveRate(ctx: ModuleCtx, body: FxRateBody): Promise<FxRateView> {
  await lockOn(ctx, 'fx-rates');
  const now = await repo.findRateOf(ctx, body.currency, body.onDate);
  if (now?.used) throw new AppError('FX_RATE_IN_USE');
  if (now) await updateRow(ctx, 'fx_rates', now.id, { rate: body.rate, ...changedBy(ctx) });
  const id = now?.id ?? (await insertRow(ctx, 'fx_rates', { currency: body.currency, on_date: body.onDate, rate: body.rate, ...madeBy(ctx) }));
  await auditModule(ctx, AUDIT_ACTIONS.FX_RATE_SAVED, 'fx_rate', id, { ...body, before: now?.rate ?? null });
  return found(await repo.findRate(ctx, id));
}
export async function removeRate(ctx: ModuleCtx, id: string): Promise<{ removed: true }> {
  await lockOn(ctx, 'fx-rates');
  const row = found(await repo.findRate(ctx, id));
  if (row.used) throw new AppError('FX_RATE_IN_USE');
  await repo.deleteRow(ctx, 'fx_rates', id);
  await auditModule(ctx, AUDIT_ACTIONS.FX_RATE_REMOVED, 'fx_rate', id, { currency: row.currency, onDate: row.onDate, rate: row.rate });
  return { removed: true };
}

export const listLuts = async (ctx: ModuleCtx): Promise<LutList> => ({ data: await repo.listLuts(ctx) });
export async function saveLut(ctx: ModuleCtx, body: LutBody): Promise<LutList> {
  const id = await insertRow(ctx, 'fx_luts', { number: body.number, valid_from: body.validFrom, valid_to: body.validTo, ...madeBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.FX_LUT_SAVED, 'fx_lut', id, { ...body });
  return listLuts(ctx);
}
export async function removeLut(ctx: ModuleCtx, id: string): Promise<LutList> {
  await lockOn(ctx, 'fx-luts');
  const row = found(await repo.findLut(ctx, id));
  if (row.used) throw new AppError('FX_RATE_IN_USE');
  await repo.deleteRow(ctx, 'fx_luts', id);
  await auditModule(ctx, AUDIT_ACTIONS.FX_LUT_REMOVED, 'fx_lut', id, { number: row.number });
  return listLuts(ctx);
}

// ------------------------------------------------------------------ invoices and bills

const TARGET = { invoice: 'sales_invoice', bill: 'purchase_bill' } as const;
/** The rupee balance of each document, as banking works it out for every invoice and bill. */
async function balances(ctx: ModuleCtx, docs: readonly repo.DocumentRecord[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const kind of ['invoice', 'bill'] as const) {
    const ids = docs.filter((d) => d.kind === kind && d.posted).map((d) => d.documentId);
    if (ids.length > 0) for (const s of await getSettlements(ctx, TARGET[kind], ids)) out.set(s.targetId, s.balance);
  }
  return out;
}
function viewOf(d: repo.DocumentRecord, balance: string | undefined): FxDocumentView {
  const inrOpen = d.posted ? money(Decimal.max(0, balance ?? 0)) : '0.00';
  const open = foreignOpen({ ...d, inrOpen });
  return {
    id: d.id,
    kind: d.kind,
    documentId: d.documentId,
    number: d.number,
    date: d.date,
    dueDate: d.dueDate,
    party: { id: d.partyId, name: d.partyName },
    currency: d.currency,
    rate: d.rate,
    foreignTotal: d.foreignTotal,
    inrTotal: d.inrTotal,
    foreignOpen: open,
    inrOpen,
    state: !d.posted ? 'undone' : Number(inrOpen) === 0 ? 'paid' : new Decimal(inrOpen).lt(d.inrTotal) ? 'part' : 'open',
  };
}
export async function listDocuments(ctx: ModuleCtx, query: FxDocumentListQuery) {
  const page = await repo.listDocuments(ctx, query);
  const open = await balances(ctx, page.data);
  return { ...page, data: page.data.map((d) => viewOf(d, open.get(d.documentId))) };
}
export async function getDocument(ctx: ModuleCtx, id: string): Promise<FxDocumentDetail> {
  const d = found(await repo.findDocument(ctx, id));
  const [party, company, lines, settlements] = [
    await masters.getParty(ctx.client, ctx.companyId, d.partyId),
    await tenancyService.getCompanyTaxProfile(ctx.client, ctx.companyId),
    await repo.listLines(ctx, id),
    await repo.listSettlements(ctx, id),
  ];
  return {
    ...viewOf(d, (await balances(ctx, [d])).get(d.documentId)),
    version: d.version,
    treatment: d.treatment,
    lutNumber: d.lutNumber,
    supplierBillNumber: d.supplierBillNumber,
    country: d.country,
    portCode: d.portCode,
    shippingBillNumber: d.shippingBillNumber,
    shippingBillDate: d.shippingBillDate,
    foreignTax: d.foreignTax,
    partyAddress: [party.addressLine1, party.addressLine2, party.city, party.pincode].filter(Boolean).join(', ') || null,
    company: { name: company.name, gstin: company.gstin },
    lines,
    settlements,
  };
}

/** It posts at once, so a company whose invoices or bills need a review or an approval is refused, as at the shop counter. */
async function assertMayIssue(ctx: ModuleCtx, kind: FxKind, id: string | null): Promise<void> {
  if (id) await reviewService.assertNoApprovalRule(ctx, REVIEW_TYPE[kind], id);
  else await reviewService.assertDirectPostAllowed(ctx, REVIEW_TYPE[kind]);
}
/** The 0 % rate an export under a letter of undertaking is billed at. */
async function zeroRate(ctx: ModuleCtx): Promise<string> {
  const { data } = await masters.listTaxRates(ctx.client, ctx.companyId, { page: 1, pageSize: 100, status: 'active', sort: 'rate:asc' });
  const zero = data.find((r) => Number(r.rate) === 0 && Number(r.cessRate) === 0);
  if (!zero) throw new AppError('FX_ZERO_RATE_MISSING');
  return zero.id;
}

export async function createDocument(ctx: ModuleCtx, body: FxDocumentBody): Promise<FxDocumentDetail> {
  await assertMayIssue(ctx, body.kind, null);
  const party = await masters.getParty(ctx.client, ctx.companyId, body.partyId);
  if (party.stateCode !== ABROAD) throw new AppError('FX_PARTY_NOT_ABROAD', { name: party.name });
  const lut = body.treatment === 'lut' ? await repo.findLutFor(ctx, body.date) : null;
  if (body.treatment === 'lut' && !lut) throw new AppError('FX_LUT_MISSING', { date: body.date });
  const taxRateId = lut ? await zeroRate(ctx) : null;
  const lines = body.lines.map((l) => ({
    itemId: l.itemId,
    description: l.description,
    quantity: l.quantity,
    rate: inrPrice(l.rate, body.rate),
    discount: l.discountPercent && Number(l.discountPercent) > 0 ? { kind: 'percent' as const, value: l.discountPercent } : null,
    ...(taxRateId ? { taxRateId } : {}),
  }));
  const common = { date: body.date, ...(body.dueDate ? { dueDate: body.dueDate } : {}), pricesIncludeTax: false };

  let documentId: string;
  let taxInr = '0';
  if (body.kind === 'invoice') {
    documentId = (await salesDocuments.createDraft(ctx, invoices.INVOICE_SPEC, { ...common, customerId: party.id, placeOfSupply: ABROAD, lines })).id;
    await assertMayIssue(ctx, 'invoice', documentId);
    const header = await salesDocuments.lockDocument(ctx, invoices.INVOICE_SPEC, documentId);
    taxInr = sum([header.igstTotal, header.cessTotal]);
    await invoices.post(ctx, documentId, { expectedVersion: header.version });
  } else {
    const reverseCharge = body.treatment === 'reverse_charge';
    documentId = (
      await purchaseDocuments.createDraft(ctx, bills.BILL_SPEC, { ...common, supplierId: party.id, supplierBillNumber: body.supplierBillNumber, roundOffEnabled: false, lines: lines.map((l) => ({ ...l, reverseCharge })) })
    ).id;
    await assertMayIssue(ctx, 'bill', documentId);
    const header = await purchaseDocuments.lockDocument(ctx, bills.BILL_SPEC, documentId);
    await bills.post(ctx, documentId, { expectedVersion: header.version });
  }

  const amounts = body.lines.map(fxLineAmount);
  const tax = foreignTax(taxInr, body.rate);
  const total = sum([...amounts, tax]);
  if (Number(total) === 0) throw fieldError('lines.0.rate', 'TOO_SMALL');
  const id = await insertRow(ctx, 'fx_documents', {
    kind: body.kind,
    [body.kind === 'invoice' ? 'sales_document_id' : 'purchase_document_id']: documentId,
    currency: body.currency,
    rate: body.rate,
    foreign_total: total,
    foreign_tax: tax,
    treatment: body.treatment,
    lut_id: lut?.id ?? null,
    ...shippingValues(body),
    ...madeBy(ctx),
  });
  for (const [i, l] of body.lines.entries())
    await insertRow(ctx, 'fx_document_lines', { fx_document_id: id, line_no: i + 1, item_id: l.itemId, description: l.description, quantity: l.quantity, rate: l.rate, discount_percent: l.discountPercent, amount: amounts[i] });
  const detail = await getDocument(ctx, id);
  await auditModule(ctx, AUDIT_ACTIONS.FX_DOCUMENT_MADE, 'fx_document', id, { kind: body.kind, number: detail.number, currency: body.currency, rate: body.rate, total, inr: detail.inrTotal });
  return detail;
}
const shippingValues = (b: Pick<FxShippingBody, 'country' | 'portCode' | 'shippingBillNumber' | 'shippingBillDate'>) => ({
  country: b.country,
  port_code: b.portCode,
  shipping_bill_number: b.shippingBillNumber,
  shipping_bill_date: b.shippingBillDate,
});
export async function saveShipping(ctx: ModuleCtx, id: string, body: FxShippingBody): Promise<FxDocumentDetail> {
  const d = await lockedDocument(ctx, id);
  assertRecordVersion(d.version, body.version);
  await updateRow(ctx, 'fx_documents', id, { ...shippingValues(body), ...changedBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.FX_SHIPPING_SAVED, 'fx_document', id, { number: d.number, ...shippingValues(body) });
  return getDocument(ctx, id);
}
/** The posted document, held against a payment, an undo or a valuation running at the same time. */
async function lockedDocument(ctx: ModuleCtx, id: string): Promise<repo.DocumentRecord> {
  await lockOn(ctx, 'fx-books');
  const d = found(await repo.findDocument(ctx, id));
  assertState(d.posted);
  return d;
}
export async function undoDocument(ctx: ModuleCtx, id: string, reason: string): Promise<FxDocumentDetail> {
  const d = await lockedDocument(ctx, id);
  if ((await repo.listSettlements(ctx, id)).some((s) => !s.undone)) throw new AppError('FX_PAID_FIRST');
  await reviewService.assertPostedChangeAllowed(ctx, REVIEW_TYPE[d.kind]);
  if (d.kind === 'invoice') {
    const { version } = await salesDocuments.lockDocument(ctx, invoices.INVOICE_SPEC, d.documentId);
    await invoices.voidInvoice(ctx, d.documentId, { expectedVersion: version, reason });
  } else {
    const { version } = await purchaseDocuments.lockDocument(ctx, bills.BILL_SPEC, d.documentId);
    await bills.voidBill(ctx, d.documentId, { expectedVersion: version, reason });
  }
  await auditModule(ctx, AUDIT_ACTIONS.FX_DOCUMENT_UNDONE, 'fx_document', id, { number: d.number, reason });
  return getDocument(ctx, id);
}

// ------------------------------------------------------------------ payments

async function partyLedger(ctx: ModuleCtx, partyId: string): Promise<string> {
  const [target] = await masters.getPartyPostingTargets(ctx.client, ctx.companyId, [partyId]);
  return found(target?.ledgerId);
}
/**
 * Money received or paid at the day's rate. One entry: the bank at what really moved, the party at what the books hold
 * for that part, and the difference as an exchange gain or loss. The entry is then matched to the invoice or bill.
 */
export async function settleDocument(ctx: ModuleCtx, id: string, body: FxSettlementBody): Promise<FxDocumentDetail> {
  await assertMayPost(ctx);
  const d = await lockedDocument(ctx, id);
  if (body.date < d.date) throw fieldError('date', 'DATE_RANGE_INVALID');
  if (body.date > (await today(ctx))) throw fieldError('date', 'DATE_RANGE_INVALID');
  if (!(await masters.listCashBankLedgers(ctx.client, ctx.companyId)).some((l) => l.id === body.ledgerId)) throw fieldError('ledgerId', 'NOT_ALLOWED');
  const now = viewOf(d, (await balances(ctx, [d])).get(d.documentId));
  if (new Decimal(body.foreignAmount).gt(now.foreignOpen)) throw new AppError('FX_OVER_OPEN', { open: `${d.currency} ${now.foreignOpen}` });
  const { inr, booked, gain } = settle({ ...d, inrOpen: now.inrOpen }, body.foreignAmount, body.rate);
  if (Number(inr) === 0 || Number(booked) === 0) throw fieldError('foreignAmount', 'TOO_SMALL');
  const comesIn = d.kind === 'invoice';
  if (comesIn && new Decimal(body.bankCharges).gte(inr)) throw fieldError('bankCharges', 'TOO_LARGE');

  const settlementId = await insertRow(ctx, 'fx_settlements', {
    fx_document_id: id,
    paid_on: body.date,
    foreign_amount: body.foreignAmount,
    rate: body.rate,
    inr_amount: inr,
    booked_amount: booked,
    bank_charges: body.bankCharges,
    gain,
    ledger_id: body.ledgerId,
    reference: body.reference,
    ...madeBy(ctx),
  });
  const ledgers = await accounting.resolveLedgerDefaults(ctx, ['fx_realised', 'fx_bank_charges']);
  const sign = comesIn ? 1 : -1;
  const voucher = await accounting.postVoucher(ctx, {
    type: comesIn ? 'receipt' : 'payment',
    date: body.date,
    narration: `${d.number}: ${d.currency} ${money(body.foreignAmount)} at ${body.rate}${body.reference ? ` (${body.reference})` : ''}`,
    lines: voucherLines([
      { ledgerId: body.ledgerId, amount: new Decimal(inr).times(sign).minus(body.bankCharges) },
      { ledgerId: ledgers.fx_bank_charges.id, amount: body.bankCharges },
      { ledgerId: await partyLedger(ctx, d.partyId), amount: new Decimal(booked).times(-sign) },
      { ledgerId: ledgers.fx_realised.id, amount: new Decimal(gain).negated() },
    ]),
    source: { module: MODULE, type: SETTLEMENT, id: settlementId },
  });
  const { token } = await getVoucherSettlements(ctx, voucher.id, { ownedBy: SETTLEMENT });
  await putVoucherSettlements(ctx, voucher.id, { token, allocations: [{ targetType: TARGET[d.kind], targetId: d.documentId, amount: booked }] }, { ownedBy: SETTLEMENT });
  await updateRow(ctx, 'fx_settlements', settlementId, { voucher_id: voucher.id });
  await auditModule(ctx, AUDIT_ACTIONS.FX_SETTLED, 'fx_settlement', settlementId, { number: d.number, currency: d.currency, amount: money(body.foreignAmount), rate: body.rate, inr, gain });
  return getDocument(ctx, id);
}
export async function undoSettlement(ctx: ModuleCtx, id: string, settlementId: string, reason: string): Promise<FxDocumentDetail> {
  await assertMayVoid(ctx);
  const d = await lockedDocument(ctx, id);
  const s = found((await repo.listSettlements(ctx, id)).find((x) => x.id === settlementId));
  assertState(!s.undone);
  const { token } = await getVoucherSettlements(ctx, s.voucherId, { ownedBy: SETTLEMENT });
  await putVoucherSettlements(ctx, s.voucherId, { token, allocations: [] }, { ownedBy: SETTLEMENT });
  await undoVoucher(ctx, MODULE, s.voucherId, reason);
  await updateRow(ctx, 'fx_settlements', settlementId, { undone_at: new Date(), undo_reason: reason, ...changedBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.FX_SETTLEMENT_UNDONE, 'fx_settlement', settlementId, { number: d.number, amount: s.foreignAmount, reason });
  return getDocument(ctx, id);
}

// ------------------------------------------------------------------ value at a date

/** Every unpaid document as it stood on a day, valued at that day's rate. */
async function valuedRows(ctx: ModuleCtx, asOf: string): Promise<FxValuedRow[]> {
  const docs = await repo.listPosted(ctx, asOf);
  if (docs.length === 0) return [];
  const open = new Map<string, string>();
  for (const side of ['receivable', 'payable'] as const) for (const i of await openItemsAsOf(ctx, { side, asOf, partyIds: [...new Set(docs.map((d) => d.partyId))] })) open.set(i.targetId, i.balance);
  const rates = await repo.ratesOn(ctx, asOf);
  return docs.flatMap((d) => {
    const inrOpen = money(Decimal.max(0, open.get(d.documentId) ?? 0));
    const left = foreignOpen({ ...d, inrOpen });
    if (Number(left) === 0) return [];
    const rate = rates.get(d.currency)?.rate ?? null;
    const value = rate === null ? null : revalue({ kind: d.kind, foreignOpen: left, inrOpen }, rate);
    return [{ id: d.id, kind: d.kind, number: d.number, date: d.date, dueDate: d.dueDate, party: { id: d.partyId, name: d.partyName }, currency: d.currency, bookedRate: d.rate, foreignOpen: left, inrOpen, rate, inrNow: value?.inr ?? null, gain: value?.gain ?? null }];
  });
}
/** No later than today: what is still to happen cannot be known. */
async function pastDay(ctx: ModuleCtx, asOf: string | undefined): Promise<string> {
  const now = await today(ctx);
  if (asOf && asOf > now) throw fieldError('asOf', 'DATE_RANGE_INVALID');
  return asOf ?? now;
}
export async function getOutstanding(ctx: ModuleCtx, asked: string | undefined): Promise<FxOutstanding> {
  const asOf = await pastDay(ctx, asked);
  const rows = await valuedRows(ctx, asOf);
  const groups = new Map<string, FxValuedRow[]>();
  for (const r of rows) groups.set(`${r.kind}|${r.currency}`, [...(groups.get(`${r.kind}|${r.currency}`) ?? []), r]);
  return {
    asOf,
    rows,
    totals: [...groups.values()].map((g) => ({
      kind: g[0]!.kind,
      currency: g[0]!.currency,
      foreignOpen: sum(g.map((r) => r.foreignOpen)),
      inrOpen: sum(g.map((r) => r.inrOpen)),
      inrNow: g[0]!.inrNow === null ? null : sum(g.map((r) => r.inrNow!)),
    })),
    missingRates: [...new Set(rows.filter((r) => r.rate === null).map((r) => r.currency))],
  };
}

export async function listRevaluations(ctx: ModuleCtx): Promise<FxRevaluationList> {
  const rows = await repo.listRevaluations(ctx);
  const latest = rows.find((r) => !r.undone)?.id;
  return { data: rows.map((r) => ({ ...r, canUndo: r.id === latest })) };
}
/**
 * Writes the value of everything unpaid at a period end, and the same entry the other way round dated the next day, so
 * the period shows the real value and each document keeps its own rate until it is paid.
 */
export async function revalueBooks(ctx: ModuleCtx, body: FxRevaluationBody): Promise<FxRevaluationList> {
  await assertMayPost(ctx);
  await lockOn(ctx, 'fx-books');
  await lockOn(ctx, 'fx-rates');
  const asOf = await pastDay(ctx, body.asOf);
  const latest = (await repo.listRevaluations(ctx)).find((r) => !r.undone);
  if (latest && latest.asOf >= asOf) throw new AppError('FX_REVALUED_LATER', { date: latest.asOf });
  const rows = await valuedRows(ctx, asOf);
  const missing = rows.find((r) => r.rate === null);
  if (missing) throw new AppError('FX_RATE_MISSING', { currency: missing.currency, date: asOf });
  const moved = rows.filter((r) => Number(r.gain) !== 0);
  if (moved.length === 0) throw new AppError('FX_NOTHING_TO_REVALUE');

  const total = sum(moved.map((r) => r.gain!));
  const id = await insertRow(ctx, 'fx_revaluations', { as_of: asOf, gain: total, ...madeBy(ctx) });
  for (const r of moved)
    await insertRow(ctx, 'fx_revaluation_lines', { revaluation_id: id, fx_document_id: r.id, foreign_open: r.foreignOpen, booked_inr: r.inrOpen, rate: r.rate, revalued_inr: r.inrNow, gain: r.gain });
  // A gain raises what a customer owes and lowers what a supplier is owed: a debit to the party either way.
  const lines: PostingLine[] = [];
  for (const r of moved) lines.push({ ledgerId: await partyLedger(ctx, r.party.id), amount: r.gain!, narration: `${r.number}: ${r.currency} ${r.foreignOpen} at ${r.rate}` });
  const { fx_unrealised: ledger } = await accounting.resolveLedgerDefaults(ctx, ['fx_unrealised']);
  lines.push({ ledgerId: ledger.id, amount: new Decimal(total).negated() });
  const post = (type: 'fx_revaluation' | 'fx_revaluation_reversal', date: string, narration: string, sign: 1 | -1) =>
    accounting.postVoucher(ctx, { type: 'journal', date, narration, lines: voucherLines(lines.map((l) => ({ ...l, amount: new Decimal(l.amount).times(sign) }))), source: { module: MODULE, type, id } });
  const voucher = await post('fx_revaluation', asOf, `Foreign balances at the rate of ${asOf}`, 1);
  const reversal = await post('fx_revaluation_reversal', addDays(asOf, 1), `Reversal of foreign balances at the rate of ${asOf}`, -1);
  await updateRow(ctx, 'fx_revaluations', id, { voucher_id: voucher.id, reversal_voucher_id: reversal.id });
  await auditModule(ctx, AUDIT_ACTIONS.FX_REVALUED, 'fx_revaluation', id, { asOf, gain: total, documents: moved.length });
  return listRevaluations(ctx);
}
export async function undoRevaluation(ctx: ModuleCtx, id: string, reason: string): Promise<FxRevaluationList> {
  await assertMayVoid(ctx);
  await lockOn(ctx, 'fx-books');
  const run = found((await listRevaluations(ctx)).data.find((r) => r.id === id));
  assertState(run.canUndo);
  await undoVoucher(ctx, MODULE, run.reversalVoucherId, reason);
  await undoVoucher(ctx, MODULE, run.voucherId, reason);
  await updateRow(ctx, 'fx_revaluations', id, { undone_at: new Date(), undo_reason: reason, ...changedBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.FX_REVALUATION_UNDONE, 'fx_revaluation', id, { asOf: run.asOf, gain: run.gain, reason });
  return listRevaluations(ctx);
}

// ------------------------------------------------------------------ reports

export async function getGains(ctx: ModuleCtx, { from, to }: FxPeriodQuery): Promise<FxGains> {
  const g = await repo.gains(ctx, from, to);
  return { ...g, net: sum(g.byCurrency.map((c) => c.net)) };
}
export async function getExports(ctx: ModuleCtx, { from, to }: FxPeriodQuery): Promise<FxExports> {
  const rows = await repo.exportsBetween(ctx, from, to);
  return { rows, taxable: sum(rows.map((r) => r.taxable)), igst: sum(rows.map((r) => r.igst)), missingShipping: rows.filter((r) => !r.shippingBillNumber).length };
}
