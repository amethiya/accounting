import type {
  GstAdvance,
  GstAdvanceBody,
  GstAdvanceInvoiceList,
  GstAdvanceList,
  GstAdvanceQuery,
  GstAdvanceReceiptList,
  GstAdvanceUndoUseBody,
  GstAdvanceUseBody,
  LedgerDefaultKey,
  OnAccountItem,
  ReasonBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { ADVANCE_HEADS, addAmounts, shareOf, splitAdvance, taxOf, zeroAmounts, type AdvanceAmounts } from './gst-advances.compute.js';
import * as repo from './gst-advances.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { assertMayPost, assertMayVoid, assertRecordVersion, assertState, auditModule, fieldError, found, insertRow, lockOn, money, requirePermission, undoVoucher, updateRow, voucherLines, type ModuleCtx } from '../../common/module-kit.js';
import * as accounting from '../accounting/accounting.service.js';
import * as onAccount from '../banking/banking.on-account.service.js';
import * as masters from '../masters/masters.service.js';
import * as salesInvoices from '../sales/sales.invoices.service.js';
import * as tenancy from '../tenancy/tenancy.service.js';

/**
 * T-6704: GST on advances for services. Recording one owes the tax in the month the money came in; using it on an
 * invoice takes the same tax back in the invoice's month, because the invoice brings its own. Both post an entry
 * against "GST on Advances Received", so the GST ledgers always agree with GSTR-3B.
 */
type Reader = Pick<ModuleCtx, 'client' | 'companyId'>;
const MODULE = 'gst-advances';
const ADVANCE_SOURCE = 'gst_advance';
const USE_SOURCE = 'gst_advance_use';
/** An export has no place of supply inside India, and goes without tax or on its own terms. */
const OTHER_COUNTRY = '96';
const OUTPUT = { igst: 'output_igst', cgst: 'output_cgst', sgst: 'output_sgst', cess: 'output_cess' } as const satisfies Record<string, LedgerDefaultKey>;

for (const type of [ADVANCE_SOURCE, USE_SOURCE]) accounting.registerVoucherSource(type, { ownerModule: MODULE });
/** The receipt behind an advance, and an invoice that used one, stay as they are until the advance is undone. */
accounting.registerVoucherChangeGuard(async (ctx, voucherId) => {
  if ((await repo.listAdvances(ctx, { receiptVoucherId: voucherId, liveOnly: true })).length > 0) throw new AppError('GST_ADVANCE_RECEIPT_LINKED');
});
accounting.registerVoucherVoidGuard('sales_invoice', async (ctx, invoiceId) => {
  await lockOn(ctx, MODULE);
  if ((await repo.listUses(ctx, { invoiceId })).length > 0) throw new AppError('GST_ADVANCE_INVOICE_LINKED');
});

const sumGross = (rows: { gross: string }[]): Decimal => rows.reduce((s, r) => s.plus(r.gross), new Decimal(0));

// ---------------------------------------------------------------- reading

/** Receipts from customers that no invoice fully accounts for, with the part not yet recorded as an advance. */
async function openReceipts(db: Reader, range: { from?: string; to?: string } = {}): Promise<(OnAccountItem & { available: string })[]> {
  const [receipts, advances] = await Promise.all([
    onAccount.gatherOnAccount(db, { side: 'credit', onlyUnsettled: true, ...range }),
    repo.listAdvances(db, { liveOnly: true }),
  ]);
  return receipts
    .filter((r) => r.voucherType === 'receipt')
    .map((r) => {
      const recorded = sumGross(advances.filter((a) => a.receiptVoucherId === r.voucherId));
      return { ...r, available: money(Decimal.max(0, Decimal.min(r.unsettled, new Decimal(r.amount).minus(recorded)))) };
    })
    .filter((r) => new Decimal(r.available).gt(0));
}

/** Money from a supplier is a refund, never an advance for a sale. */
async function customersAmong(ctx: Reader, receipts: { partyId: string }[]) {
  const ids = [...new Set(receipts.map((r) => r.partyId))];
  if (ids.length === 0) return new Map<string, { stateCode: string | null }>();
  return new Map((await masters.listPartiesForReports(ctx.client, ctx.companyId, { ids })).filter((p) => p.partyType !== 'supplier').map((p) => [p.id, p]));
}

export async function listReceipts(ctx: Reader): Promise<GstAdvanceReceiptList> {
  const open = await openReceipts(ctx);
  const customers = await customersAmong(ctx, open);
  return {
    items: open.flatMap((r) => {
      const party = customers.get(r.partyId);
      if (!party) return [];
      return [{ voucherId: r.voucherId, number: r.number, date: r.date, partyId: r.partyId, partyName: r.partyName, amount: r.amount, available: r.available, stateCode: party.stateCode }];
    }),
  };
}

/** For the GSTR-1 checks: receipts of the period that nobody has said are, or are not, advances. */
export async function unreportedReceipts(ctx: Reader, range: { from: string; to: string }): Promise<OnAccountItem[]> {
  const open = await openReceipts(ctx, range);
  const customers = await customersAmong(ctx, open);
  return open.filter((r) => customers.has(r.partyId));
}

async function load(ctx: Reader, filter: repo.AdvanceFilter = {}): Promise<GstAdvance[]> {
  const rows = await repo.listAdvances(ctx, filter);
  if (rows.length === 0) return [];
  const uses = await repo.listUses(ctx, { advanceIds: rows.map((r) => r.id) });
  const receipts = new Map((await onAccount.gatherOnAccount(ctx, { side: 'credit', onlyUnsettled: false })).map((r) => [r.voucherId, r]));
  const toUse = new Set<string>();
  for (const voucherId of new Set(rows.map((r) => r.receiptVoucherId))) {
    const receipt = receipts.get(voucherId);
    if (!receipt) continue;
    const live = (filter.id ? await repo.listAdvances(ctx, { receiptVoucherId: voucherId, liveOnly: true }) : rows.filter((r) => r.receiptVoucherId === voucherId && !r.cancelled));
    const used = sumGross(filter.id ? await repo.listUses(ctx, { advanceIds: live.map((a) => a.id) }) : uses.filter((u) => live.some((a) => a.id === u.advanceId)));
    // What was matched beyond the part that is not an advance must have come out of the advance.
    if (new Decimal(receipt.settled).minus(new Decimal(receipt.amount).minus(sumGross(live))).gt(used)) toUse.add(voucherId);
  }
  return rows.map(({ cancelled, regime, ...r }) => {
    const own = uses.filter((u) => u.advanceId === r.id);
    const left = new Decimal(r.gross).minus(sumGross(own));
    return {
      ...r,
      taxRate: new Decimal(r.taxRate).toString(),
      status: cancelled ? 'cancelled' : left.isZero() ? 'used' : 'open',
      supplyType: regime === 'inter' ? 'INTER' : 'INTRA',
      left: cancelled ? '0.00' : money(left),
      toUse: !cancelled && left.gt(0) && toUse.has(r.receiptVoucherId),
      uses: own.map(({ advanceId: _advanceId, ...u }) => u),
    };
  });
}

export async function list(ctx: Reader, query: GstAdvanceQuery): Promise<GstAdvanceList> {
  const items = await load(ctx);
  return { items: query.status ? items.filter((a) => a.status === query.status) : items };
}

async function get(ctx: Reader, id: string): Promise<GstAdvance> {
  return found((await load(ctx, { id }))[0]);
}

/** What the GST returns need: live advances dated up to the end of the period, each with its uses. */
export interface AdvanceForReturn extends repo.AdvanceRow {
  uses: repo.UseRow[];
}
export async function listForReturn(ctx: Reader, range: { from: string; to: string }): Promise<AdvanceForReturn[]> {
  const rows = await repo.listAdvances(ctx, { until: range.to, liveOnly: true });
  if (rows.length === 0) return [];
  const uses = await repo.listUses(ctx, { advanceIds: rows.map((r) => r.id) });
  return rows.map((r) => ({ ...r, uses: uses.filter((u) => u.advanceId === r.id && u.date <= range.to) }));
}
/** Advances whose receipt was matched to an invoice without taking the advance's tax back. */
export async function listToUse(ctx: Reader): Promise<GstAdvance[]> {
  return (await load(ctx, { liveOnly: true })).filter((a) => a.toUse);
}

export async function listInvoices(ctx: ModuleCtx, id: string): Promise<GstAdvanceInvoiceList> {
  const advance = await get(ctx, id);
  const [invoices, uses] = await Promise.all([salesInvoices.listInvoicesForSettlement(ctx, { partyId: advance.partyId, status: 'posted' }), repo.listUses(ctx)]);
  return {
    items: invoices
      .filter((i) => i.date >= advance.date)
      .map((i) => ({ id: i.id, number: i.number, date: i.date, total: i.partyAmount, room: money(Decimal.max(0, new Decimal(i.partyAmount).minus(sumGross(uses.filter((u) => u.invoiceId === i.id))))) }))
      .filter((i) => new Decimal(i.room).gt(0)),
  };
}

// ---------------------------------------------------------------- writing

/** Owes the tax (`due`) or takes it back. */
async function post(ctx: ModuleCtx, kind: 'due' | 'back', amounts: AdvanceAmounts, input: { date: string; narration: string; type: string; id: string }): Promise<string> {
  const ledgers = await accounting.resolveLedgerDefaults(ctx, ['gst_on_advances', ...ADVANCE_HEADS.map((h) => OUTPUT[h])]);
  const sign = kind === 'due' ? 1 : -1;
  const voucher = await accounting.postVoucher(ctx, {
    type: 'journal',
    date: input.date,
    narration: input.narration,
    lines: voucherLines([
      { ledgerId: ledgers.gst_on_advances.id, amount: new Decimal(taxOf(amounts)).times(sign) },
      ...ADVANCE_HEADS.map((h) => ({ ledgerId: ledgers[OUTPUT[h]].id, amount: new Decimal(amounts[h]).times(-sign) })),
    ]),
    source: { module: MODULE, type: input.type, id: input.id },
  });
  return voucher.id;
}
const amountColumns = ({ gross, taxable, igst, cgst, sgst, cess }: AdvanceAmounts) => ({ gross, taxable, igst, cgst, sgst, cess });

export async function record(ctx: ModuleCtx, body: GstAdvanceBody): Promise<GstAdvance> {
  requirePermission(ctx, 'accounting.approve');
  await assertMayPost(ctx);
  await lockOn(ctx, MODULE);
  const receipt = (await listReceipts(ctx)).items.find((r) => r.voucherId === body.voucherId);
  if (!receipt) throw fieldError('voucherId', 'OPTION_INVALID');
  if (new Decimal(body.gross).gt(receipt.available)) throw new AppError('GST_ADVANCE_TOO_LARGE', { max: receipt.available });
  const company = await tenancy.getCompanyTaxProfile(ctx.client, ctx.companyId);
  if (!company.stateCode || !company.gstin) throw new AppError('GST_COMPANY_NOT_REGISTERED');
  if (body.placeOfSupply === OTHER_COUNTRY) throw fieldError('placeOfSupply', 'OPTION_INVALID');
  const rate = await masters.getTaxRate(ctx.client, ctx.companyId, body.taxRateId);
  if (rate.status !== 'active' || !new Decimal(rate.rate).gt(0)) throw fieldError('taxRateId', 'OPTION_INVALID');

  const { regime, ...amounts } = splitAdvance({ gross: body.gross, taxRate: rate.rate, cessRate: rate.cessRate, supplierStateCode: company.stateCode, placeOfSupply: body.placeOfSupply });
  const id = await insertRow(ctx, 'gst_advances', {
    receipt_voucher_id: receipt.voucherId, receipt_number: receipt.number, date: receipt.date, party_id: receipt.partyId, party_name: receipt.partyName,
    place_of_supply: body.placeOfSupply, regime, tax_rate_id: rate.id, tax_rate: rate.rate, ...amountColumns(amounts), note: body.note,
    created_by: ctx.actor.userId, updated_by: ctx.actor.userId,
  });
  const voucherId = await post(ctx, 'due', amounts, { date: receipt.date, narration: `GST on advance from ${receipt.partyName}, receipt ${receipt.number ?? ''}`.trim(), type: ADVANCE_SOURCE, id });
  await updateRow(ctx, 'gst_advances', id, { voucher_id: voucherId });
  await auditModule(ctx, AUDIT_ACTIONS.GST_ADVANCE_RECORDED, 'gst_advance', id, { receipt: receipt.number, party: receipt.partyName, gross: amounts.gross, tax: taxOf(amounts) });
  return get(ctx, id);
}

async function lockedAdvance(ctx: ModuleCtx, id: string, version: number): Promise<GstAdvance> {
  await lockOn(ctx, MODULE);
  const advance = await get(ctx, id);
  assertRecordVersion(advance.version, version);
  assertState(advance.status !== 'cancelled');
  return advance;
}

export async function use(ctx: ModuleCtx, id: string, body: GstAdvanceUseBody): Promise<GstAdvance> {
  requirePermission(ctx, 'accounting.approve');
  await assertMayPost(ctx);
  const advance = await lockedAdvance(ctx, id, body.version);
  const invoice = (await listInvoices(ctx, id)).items.find((i) => i.id === body.invoiceId);
  if (!invoice) throw fieldError('invoiceId', 'OPTION_INVALID');
  const max = Decimal.min(advance.left, invoice.room);
  if (new Decimal(body.gross).gt(max)) throw new AppError('GST_ADVANCE_TOO_LARGE', { max: money(max) });

  const left = addAmounts(advance, advance.uses.reduce((s, u) => addAmounts(s, u), zeroAmounts()), -1);
  const amounts = shareOf(advance, left, body.gross);
  const useId = await insertRow(ctx, 'gst_advance_uses', {
    advance_id: id, invoice_id: invoice.id, invoice_number: invoice.number, date: invoice.date, ...amountColumns(amounts), created_by: ctx.actor.userId, updated_by: ctx.actor.userId,
  });
  const voucherId = await post(ctx, 'back', amounts, { date: invoice.date, narration: `GST on advance used on invoice ${invoice.number ?? ''}`.trim(), type: USE_SOURCE, id: useId });
  await updateRow(ctx, 'gst_advance_uses', useId, { voucher_id: voucherId });
  await updateRow(ctx, 'gst_advances', id, { updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.GST_ADVANCE_ADJUSTED, 'gst_advance', id, { invoice: invoice.number, gross: amounts.gross, tax: taxOf(amounts) });
  return get(ctx, id);
}

export async function undoUse(ctx: ModuleCtx, id: string, body: GstAdvanceUndoUseBody): Promise<GstAdvance> {
  requirePermission(ctx, 'accounting.delete');
  await assertMayVoid(ctx);
  const advance = await lockedAdvance(ctx, id, body.version);
  const row = found(advance.uses.find((u) => u.id === body.useId));
  await undoVoucher(ctx, MODULE, row.voucherId, body.reason);
  await updateRow(ctx, 'gst_advance_uses', row.id, { undone_at: new Date(), undo_reason: body.reason, updated_by: ctx.actor.userId });
  await updateRow(ctx, 'gst_advances', id, { updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.GST_ADVANCE_ADJUSTMENT_UNDONE, 'gst_advance', id, { invoice: row.invoiceNumber, gross: row.gross, reason: body.reason });
  return get(ctx, id);
}

export async function cancel(ctx: ModuleCtx, id: string, body: ReasonBody): Promise<GstAdvance> {
  requirePermission(ctx, 'accounting.delete');
  await assertMayVoid(ctx);
  const advance = await lockedAdvance(ctx, id, body.version);
  if (advance.uses.length > 0) throw new AppError('GST_ADVANCE_IN_USE');
  await undoVoucher(ctx, MODULE, advance.voucherId, body.reason);
  await updateRow(ctx, 'gst_advances', id, { cancelled_at: new Date(), cancel_reason: body.reason, updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.GST_ADVANCE_CANCELLED, 'gst_advance', id, { receipt: advance.receiptNumber, gross: advance.gross, reason: body.reason });
  return get(ctx, id);
}
