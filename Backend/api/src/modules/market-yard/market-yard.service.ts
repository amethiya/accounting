import type {
  ReasonBody,
  YardBillBody,
  YardBillDetail,
  YardBillPreview,
  YardBillPreviewBody,
  YardBillQuery,
  YardChargeBody,
  YardChargeList,
  YardChargeUpdateBody,
  YardChargeView,
  YardLotBody,
  YardLotDetail,
  YardLotQuery,
  YardPartyList,
  YardRegister,
  YardRegisterQuery,
  YardSaleBody,
  YardSaleList,
  YardSaleView,
  YardSide,
  YardTreatment,
  YardUnbilledQuery,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { chargeAmount, goodsValue } from './market-yard.compute.js';
import * as repo from './market-yard.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import {
  assertMayPost,
  assertMayVoid,
  assertRecordVersion,
  assertState,
  auditModule,
  fieldError,
  found,
  insertRow,
  lockOn,
  money,
  nextCode,
  undoVoucher,
  uniqueName,
  updateRow,
  voucherLines,
  type ModuleCtx,
} from '../../common/module-kit.js';
import * as accountingReports from '../accounting/accounting.reports.service.js';
import * as accounting from '../accounting/accounting.service.js';
import * as masters from '../masters/masters.service.js';

/**
 * Commission agents in a market yard. The goods never belong to the agent, so they do not enter its stock, sales or
 * purchases: the buyer's bill puts their value into one in-between account and the seller's bill takes it out again.
 * Commission is the agent's income; market fee, labour and the like are owed to others until paid.
 */
const MODULE = 'market_yard';
const SOURCE = 'yard_bill';
accounting.registerVoucherSource(SOURCE, { ownerModule: MODULE });

const REGISTER_MAX_ROWS = 2000;
const who = (ctx: ModuleCtx) => ({ created_by: ctx.actor.userId, updated_by: ctx.actor.userId });
const total = (values: Decimal.Value[]): Decimal => values.reduce<Decimal>((s, v) => s.plus(v), new Decimal(0));
const plain = (v: Decimal): string => new Decimal(v.toFixed(4)).toFixed();

// ------------------------------------------------------------------ charges

export const listCharges = async (ctx: ModuleCtx): Promise<YardChargeList> => ({ data: await repo.listCharges(ctx) });

const NATURE_OF: Record<YardTreatment, 'income' | 'liability'> = { income: 'income', payable: 'liability' };
async function chargeLedger(ctx: ModuleCtx, body: YardChargeBody): Promise<string> {
  const nature = NATURE_OF[body.treatment];
  const same = body.ledgerId ? null : await masters.findLedgerByName(ctx.client, ctx.companyId, body.name);
  const id = body.ledgerId ?? same?.id;
  if (id) {
    const [ledger] = await masters.listReportLedgers(ctx.client, ctx.companyId, [id]);
    if (!ledger) throw fieldError('ledgerId', 'NOT_FOUND');
    if (ledger.status !== 'active') throw fieldError('ledgerId', 'INACTIVE');
    if (ledger.nature !== nature) throw fieldError('ledgerId', 'NOT_ALLOWED');
    return ledger.id;
  }
  const key = body.treatment === 'income' ? 'direct_income' : 'current_liabilities';
  const groupId = (await masters.listSystemGroupIds(ctx.client, ctx.companyId))[key];
  if (!groupId) throw new AppError('MASTERS_SYSTEM_GROUP_MISSING', { name: key });
  return (await masters.createLedger(ctx.client, ctx.companyId, { name: body.name, groupId }, ctx.actor)).id;
}

export async function createCharge(ctx: ModuleCtx, body: YardChargeBody): Promise<YardChargeView> {
  await lockOn(ctx, 'yard_charges');
  const ledgerId = await chargeLedger(ctx, body);
  const id = await uniqueName(body.name, () => insertRow(ctx, 'yard_charges', { name: body.name, side: body.side, basis: body.basis, rate: body.rate, treatment: body.treatment, ledger_id: ledgerId, ...who(ctx) }));
  await auditModule(ctx, AUDIT_ACTIONS.YARD_CHARGE_SAVED, 'yard_charge', id, { name: body.name, side: body.side, basis: body.basis, rate: body.rate });
  return found(await repo.findCharge(ctx, id));
}

export async function updateCharge(ctx: ModuleCtx, id: string, body: YardChargeUpdateBody): Promise<YardChargeView> {
  assertRecordVersion(found(await repo.findCharge(ctx, id)).version, body.version);
  await uniqueName(body.name, () => updateRow(ctx, 'yard_charges', id, { name: body.name, basis: body.basis, rate: body.rate, status: body.status, updated_by: ctx.actor.userId }));
  await auditModule(ctx, AUDIT_ACTIONS.YARD_CHARGE_SAVED, 'yard_charge', id, { name: body.name, basis: body.basis, rate: body.rate, status: body.status });
  return found(await repo.findCharge(ctx, id));
}

// ------------------------------------------------------------------ goods that came in, and their sales

export const listLots = (ctx: ModuleCtx, query: YardLotQuery) => repo.listLots(ctx, query);
export async function getLot(ctx: ModuleCtx, id: string): Promise<YardLotDetail> {
  return { ...found(await repo.findLot(ctx, id)), sales: await repo.salesOfLot(ctx, id) };
}

async function activeParty(ctx: ModuleCtx, id: string, field: string): Promise<void> {
  if ((await masters.getParty(ctx.client, ctx.companyId, id)).status !== 'active') throw fieldError(field, 'INACTIVE');
}

/** Only produce with no GST: goods that carry it need a tax invoice, which the sales screens make. */
async function untaxedItem(ctx: ModuleCtx, id: string): Promise<void> {
  const item = await masters.getItem(ctx.client, ctx.companyId, id);
  if (item.status !== 'active') throw fieldError('itemId', 'INACTIVE');
  if (item.itemType !== 'goods') throw fieldError('itemId', 'NOT_ALLOWED');
  if (!item.taxRateId) return;
  const [rate] = await masters.getTaxRatesByIds(ctx.client, ctx.companyId, [item.taxRateId]);
  if (rate && Number(rate.rate) > 0) throw new AppError('YARD_ITEM_TAXED', { item: item.name });
}

export async function createLot(ctx: ModuleCtx, body: YardLotBody): Promise<YardLotDetail> {
  await activeParty(ctx, body.sellerId, 'sellerId');
  await untaxedItem(ctx, body.itemId);
  const code = await nextCode(ctx, 'LOT');
  const id = await insertRow(ctx, 'yard_lots', { code, date: body.date, seller_id: body.sellerId, item_id: body.itemId, bags: body.bags, weight: body.weight, vehicle: body.vehicle, note: body.note, ...who(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.YARD_LOT_SAVED, 'yard_lot', id, { code, date: body.date, bags: body.bags });
  return getLot(ctx, id);
}

async function openLot(ctx: ModuleCtx, id: string, version: number): Promise<repo.LotRow> {
  await lockOn(ctx, `yard_lot:${id}`);
  const lot = found(await repo.findLot(ctx, id));
  assertRecordVersion(lot.version, version);
  assertState(lot.status !== 'voided');
  return lot;
}

export async function voidLot(ctx: ModuleCtx, id: string, body: ReasonBody): Promise<YardLotDetail> {
  const lot = await openLot(ctx, id, body.version);
  if (Number(lot.soldAmount) > 0) throw new AppError('YARD_LOT_HAS_SALES');
  await updateRow(ctx, 'yard_lots', id, { voided_at: new Date(), void_reason: body.reason, updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.YARD_LOT_VOIDED, 'yard_lot', id, { code: lot.code, reason: body.reason });
  return getLot(ctx, id);
}

export async function sell(ctx: ModuleCtx, lotId: string, body: YardSaleBody): Promise<YardLotDetail> {
  const lot = await openLot(ctx, lotId, body.version);
  if (body.date < lot.date) throw fieldError('date', 'DATE_RANGE_INVALID');
  await activeParty(ctx, body.buyerId, 'buyerId');
  if (body.buyerId === lot.seller.id) throw fieldError('buyerId', 'NOT_ALLOWED');
  // Bagged goods are counted by the bag, because each bag is weighed again at the auction; loose goods by weight.
  if (lot.bags > 0) {
    if (body.bags === 0) throw fieldError('bags', 'REQUIRED');
    if (lot.soldBags + body.bags > lot.bags) throw new AppError('YARD_LOT_SHORT', { available: String(lot.bags - lot.soldBags) }, { fieldIssues: { bags: [{ code: 'TOO_LARGE' }] } });
  } else {
    if (body.bags > 0) throw fieldError('bags', 'NOT_ALLOWED');
    const left = new Decimal(lot.weight).minus(lot.soldWeight);
    if (left.lt(body.weight)) throw new AppError('YARD_LOT_SHORT', { available: `${plain(left)} kg` }, { fieldIssues: { weight: [{ code: 'TOO_LARGE' }] } });
  }
  const amount = goodsValue(body.weight, body.rate, body.ratePerKg);
  if (amount.lte(0)) throw fieldError('rate', 'TOO_SMALL');
  const id = await insertRow(ctx, 'yard_sales', { lot_id: lotId, buyer_id: body.buyerId, date: body.date, bags: body.bags, weight: body.weight, rate: body.rate, rate_per_kg: body.ratePerKg, amount: amount.toFixed(2), ...who(ctx) });
  await updateRow(ctx, 'yard_lots', lotId, { updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.YARD_SALE_SAVED, 'yard_sale', id, { code: lot.code, date: body.date, bags: body.bags, weight: body.weight, amount: amount.toFixed(2) });
  return getLot(ctx, lotId);
}

export async function voidSale(ctx: ModuleCtx, id: string, body: ReasonBody): Promise<YardLotDetail> {
  const first = found(await repo.findSale(ctx, id));
  await lockOn(ctx, `yard_lot:${first.lot.id}`);
  await lockOn(ctx, 'yard_bills');
  const sale = found(await repo.findSale(ctx, id));
  assertRecordVersion(sale.version, body.version);
  const bill = sale.buyerBill ?? sale.sellerBill;
  if (bill) throw new AppError('YARD_SALE_BILLED', { code: bill.code });
  await updateRow(ctx, 'yard_sales', id, { voided_at: new Date(), void_reason: body.reason, updated_by: ctx.actor.userId });
  await updateRow(ctx, 'yard_lots', sale.lot.id, { updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.YARD_SALE_VOIDED, 'yard_sale', id, { code: sale.lot.code, amount: sale.amount, reason: body.reason });
  return getLot(ctx, sale.lot.id);
}

// ------------------------------------------------------------------ bills

export const unbilled = async (ctx: ModuleCtx, q: YardUnbilledQuery): Promise<YardSaleList> => ({ data: await repo.unbilled(ctx, q.side, q.partyId) });

export async function parties(ctx: ModuleCtx, side: YardSide): Promise<YardPartyList> {
  const rows = await repo.listParties(ctx, side);
  const { date } = await accounting.resolveReadDate(ctx, undefined);
  const balances = await accountingReports.ledgerBalancesAsOf(ctx, rows.flatMap((r) => (r.ledgerId ? [r.ledgerId] : [])), date);
  const data = rows.map(({ ledgerId, ...r }) => ({ ...r, balance: (ledgerId && balances.get(ledgerId)) || '0.00' }));
  return { data: data.filter((r) => r.unbilledCount > 0 || Number(r.balance) !== 0) };
}

interface Draft extends YardBillPreview {
  sales: YardSaleView[];
  ledgers: Map<string, string>;
}
async function draft(ctx: ModuleCtx, body: YardBillPreviewBody): Promise<Draft> {
  const ids = [...new Set(body.saleIds)];
  const sales = await repo.unbilled(ctx, body.side, body.partyId, ids);
  if (sales.length !== ids.length) throw fieldError('saleIds', 'NOT_FOUND');
  if (sales.some((s) => s.date > body.date)) throw fieldError('date', 'DATE_RANGE_INVALID');
  const known = (await repo.listCharges(ctx)).filter((c) => c.side === body.side && c.status === 'active');
  const chosen = body.charges
    ? body.charges.map(({ chargeId, rate }) => {
        const charge = known.find((c) => c.id === chargeId);
        if (!charge) throw fieldError('charges', 'NOT_FOUND');
        if (charge.basis === 'percent' && Number(rate) > 100) throw fieldError('charges', 'TOO_LARGE');
        return { ...charge, rate: plain(new Decimal(rate)) };
      })
    : known;
  if (new Set(chosen.map((c) => c.id)).size !== chosen.length) throw fieldError('charges', 'ALREADY_EXISTS');
  const goods = total(sales.map((s) => s.amount));
  const load = { bags: sales.reduce((n, s) => n + s.bags, 0), weight: total(sales.map((s) => s.weight)), goods };
  const charges = chosen.map((c) => ({ chargeId: c.id, name: c.name, basis: c.basis, rate: c.rate, amount: money(chargeAmount(c.basis, c.rate, load)), treatment: c.treatment }));
  const chargesTotal = total(charges.map((c) => c.amount));
  const due = body.side === 'buyer' ? goods.plus(chargesTotal) : goods.minus(chargesTotal);
  if (due.lt(0)) throw new AppError('YARD_CHARGES_TOO_HIGH');
  return { sales, ledgers: new Map(chosen.map((c) => [c.id, c.ledger.id])), bags: load.bags, weight: plain(load.weight), goods: money(goods), charges, chargesTotal: money(chargesTotal), total: money(due) };
}

export async function previewBill(ctx: ModuleCtx, body: YardBillPreviewBody): Promise<YardBillPreview> {
  const { sales: _sales, ledgers: _ledgers, ...figures } = await draft(ctx, body);
  return figures;
}

export async function createBill(ctx: ModuleCtx, body: YardBillBody): Promise<YardBillDetail> {
  await assertMayPost(ctx);
  await lockOn(ctx, 'yard_bills');
  const { note, ...asked } = body;
  const d = await draft(ctx, asked);
  await activeParty(ctx, body.partyId, 'partyId');
  const [target] = await masters.getPartyPostingTargets(ctx.client, ctx.companyId, [body.partyId]);
  if (!target?.ledgerId) throw new AppError('MASTERS_PARTY_NO_CONTROL_LEDGER');
  if (!target.ledgerActive) throw new AppError('MASTERS_PARTY_CONTROL_LEDGER_INACTIVE');
  const { yard_goods: goodsLedger } = await accounting.resolveLedgerDefaults(ctx, ['yard_goods']);

  const buyer = body.side === 'buyer';
  const code = await nextCode(ctx, buyer ? 'YB' : 'YS');
  const id = await insertRow(ctx, 'yard_bills', { code, side: body.side, party_id: body.partyId, date: body.date, bags: d.bags, weight: d.weight, goods: d.goods, charges_total: d.chargesTotal, total: d.total, note, ...who(ctx) });
  for (const [i, c] of d.charges.entries()) {
    await insertRow(ctx, 'yard_bill_charges', { bill_id: id, line_no: i + 1, charge_id: c.chargeId, name: c.name, basis: c.basis, rate: c.rate, amount: c.amount, treatment: c.treatment, ledger_id: d.ledgers.get(c.chargeId), ...who(ctx) });
  }
  if ((await repo.setBill(ctx, body.side, d.sales.map((s) => s.id), id)) !== d.sales.length) throw new AppError('MODULE_VERSION_CONFLICT', { current: 0 });
  const voucher = await accounting.postVoucher(ctx, {
    type: 'journal',
    date: body.date,
    narration: `${buyer ? 'Market yard bill to buyer' : 'Market yard bill to seller'} ${code}: ${d.sales[0]![body.side].name}`,
    lines: voucherLines([
      { ledgerId: target.ledgerId, amount: buyer ? d.total : new Decimal(d.total).neg() },
      { ledgerId: goodsLedger.id, amount: buyer ? new Decimal(d.goods).neg() : d.goods },
      ...d.charges.map((c) => ({ ledgerId: d.ledgers.get(c.chargeId)!, amount: new Decimal(c.amount).neg(), narration: c.name })),
    ]),
    source: { module: MODULE, type: SOURCE, id },
  });
  await updateRow(ctx, 'yard_bills', id, { voucher_id: voucher.id });
  await auditModule(ctx, AUDIT_ACTIONS.YARD_BILL_MADE, 'yard_bill', id, { code, side: body.side, date: body.date, amount: d.total });
  return getBill(ctx, id);
}

export const listBills = (ctx: ModuleCtx, query: YardBillQuery) => repo.listBills(ctx, query);
export async function getBill(ctx: ModuleCtx, id: string): Promise<YardBillDetail> {
  const bill = found(await repo.findBill(ctx, id));
  const [charges, sales] = await Promise.all([repo.chargesOfBill(ctx, id), repo.salesOfBill(ctx, bill.side, id)]);
  return { ...bill, charges, sales };
}

export async function voidBill(ctx: ModuleCtx, id: string, body: ReasonBody): Promise<YardBillDetail> {
  await assertMayVoid(ctx);
  await lockOn(ctx, 'yard_bills');
  const bill = found(await repo.findBill(ctx, id));
  assertRecordVersion(bill.version, body.version);
  assertState(!bill.voided);
  await undoVoucher(ctx, MODULE, bill.voucherId, body.reason);
  await repo.releaseBill(ctx, bill.side, id);
  await updateRow(ctx, 'yard_bills', id, { voided_at: new Date(), void_reason: body.reason, updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.YARD_BILL_VOIDED, 'yard_bill', id, { code: bill.code, amount: bill.total, reason: body.reason });
  return getBill(ctx, id);
}

export async function register(ctx: ModuleCtx, q: YardRegisterQuery): Promise<YardRegister> {
  const [rows, { count, ...totals }, charges] = await Promise.all([repo.registerRows(ctx, q.from, q.to, REGISTER_MAX_ROWS), repo.registerTotals(ctx, q.from, q.to), repo.chargeTotals(ctx, q.from, q.to)]);
  return { rows, totals, charges, cut: count > rows.length };
}
