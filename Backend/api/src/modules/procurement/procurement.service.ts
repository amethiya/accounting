import {
  freeShare,
  stockQuantityOf,
  type BillMatchAcceptBody,
  type BillMatchQuery,
  type BillMatchView,
  type GoodsReceiptBody,
  type GoodsReceiptDetail,
  type GoodsReceiptView,
  type OpenOrderQuery,
  type OpenOrderView,
  type ProcurementSettings,
  type ReasonBody,
  type ReceivableOrder,
  type RecordListQuery,
  type RequisitionBody,
  type RequisitionDecisionBody,
  type RequisitionDetail,
  type RequisitionListQuery,
  type RequisitionOrderBody,
  type RequisitionUpdateBody,
  type RequisitionView,
  type SupplierScoreQuery,
  type SupplierScoreRow,
  type VersionBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './procurement.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { assertRecordVersion, assertState, auditModule, fieldError, found, insertRow, isoTime, lockOn, nextCode, requirePermission, updateRow, type ModuleCtx } from '../../common/module-kit.js';
import { canSeeCost } from '../../common/value-visibility.js';
import * as accounting from '../accounting/accounting.service.js';
import * as inventory from '../inventory/inventory.service.js';
import * as masters from '../masters/masters.service.js';
import { convert } from '../purchase/purchase.conversions.service.js';
import * as purchaseDocuments from '../purchase/purchase.documents.service.js';
import * as purchaseOrders from '../purchase/purchase.orders.service.js';
import { registerGoodsReceiptHook } from '../purchase/purchase.receipts.js';
import * as settingsService from '../settings/settings.service.js';

/**
 * Procurement, above purchase: a request to buy becomes an ordinary purchase order, goods are received against that
 * order and enter stock then, and the supplier's bill is compared with both. Orders, bills and the books stay
 * purchase's; nothing here posts an entry.
 */
const SOURCE = (id: string) => ({ module: 'procurement', type: 'goods_receipt', id });
inventory.registerStockSource('goods_receipt', { ownerModule: 'procurement', documentNumbers: repo.receiptNumbers, partyNames: repo.receiptSuppliers });

const changedBy = (ctx: ModuleCtx) => ({ updated_by: ctx.actor.userId });
const madeBy = (ctx: ModuleCtx) => ({ created_by: ctx.actor.userId, updated_by: ctx.actor.userId });
const seesCost = (ctx: ModuleCtx): boolean => canSeeCost(ctx.permissions as ReadonlySet<string>);
const today = async (ctx: ModuleCtx): Promise<string> => (await accounting.resolveReadDate(ctx, undefined)).today;

const DEFAULTS: ProcurementSettings = { autoApproveBelow: null, allowSelfApproval: false, quantityTolerance: '0', rateTolerance: '0', holdBills: false };
export const getSettings = async (ctx: ModuleCtx): Promise<ProcurementSettings> => (await repo.findSettings(ctx)) ?? DEFAULTS;
export async function saveSettings(ctx: ModuleCtx, body: ProcurementSettings): Promise<ProcurementSettings> {
  const id = await repo.saveSettings(ctx, body, ctx.actor.userId);
  await auditModule(ctx, AUDIT_ACTIONS.PROCUREMENT_SETTINGS_SAVED, 'procurement_settings', id, { ...body });
  return getSettings(ctx);
}

// ------------------------------------------------------------------ requests to buy

const requisitionView = (ctx: ModuleCtx, r: repo.RequisitionRecord): RequisitionView => ({
  id: r.id,
  code: r.code,
  title: r.title,
  status: r.status,
  requestedBy: { id: r.requestedById, name: r.requestedByName },
  neededBy: r.neededBy,
  estimate: seesCost(ctx) ? r.estimate : null,
  createdAt: isoTime(r.createdAt),
  version: r.version,
});
export async function listRequisitions(ctx: ModuleCtx, query: RequisitionListQuery) {
  const page = await repo.listRequisitions(ctx, query);
  return { ...page, data: page.data.map((r) => requisitionView(ctx, r)) };
}
export async function getRequisition(ctx: ModuleCtx, id: string): Promise<RequisitionDetail> {
  const r = found(await repo.findRequisition(ctx, id));
  return {
    ...requisitionView(ctx, r),
    notes: r.notes,
    decision: r.decidedBy && r.decidedAt ? { by: r.decidedBy, at: isoTime(r.decidedAt), reason: r.decisionReason } : null,
    lines: (await repo.listRequisitionLines(ctx, id)).map((l) => ({
      id: l.id,
      item: { id: l.itemId, name: l.itemName },
      unit: l.unit,
      quantity: l.quantity,
      rate: seesCost(ctx) ? l.rate : null,
      note: l.note,
      order: l.orderId ? { id: l.orderId, number: l.orderNumber } : null,
    })),
  };
}
export async function saveRequisition(ctx: ModuleCtx, id: string | null, body: RequisitionBody | RequisitionUpdateBody): Promise<RequisitionDetail> {
  const items = await masters.getItemsByIds(ctx.client, ctx.companyId, body.lines.map((l) => l.itemId));
  const active = new Set(items.filter((i) => i.status === 'active').map((i) => i.id));
  const bad = body.lines.findIndex((l) => !active.has(l.itemId));
  if (bad >= 0) throw fieldError(`lines.${bad}.itemId`, 'INACTIVE');
  const values = { title: body.title, needed_by: body.neededBy, notes: body.notes, ...changedBy(ctx) };
  let savedId = id;
  if (savedId) {
    const current = found(await repo.findRequisition(ctx, savedId));
    if ('version' in body) assertRecordVersion(current.version, body.version);
    assertState(current.status === 'draft' || current.status === 'rejected');
    // A person who may not see costs saves without them, so the estimates already there are kept.
    const kept = seesCost(ctx) ? [] : await repo.listRequisitionLines(ctx, savedId);
    body = { ...body, lines: body.lines.map((l) => ({ ...l, rate: l.rate ?? kept.find((k) => k.itemId === l.itemId)?.rate ?? null })) };
    await updateRow(ctx, 'purchase_requisitions', savedId, { ...values, status: 'draft', decided_by: null, decided_at: null, decision_reason: null });
    await repo.removeRequisitionLines(ctx, savedId);
  } else savedId = await insertRow(ctx, 'purchase_requisitions', { code: await nextCode(ctx, 'REQ'), requested_by: ctx.actor.userId, ...values, created_by: ctx.actor.userId });
  for (const [i, l] of body.lines.entries()) {
    await insertRow(ctx, 'purchase_requisition_lines', { requisition_id: savedId, line_no: i + 1, item_id: l.itemId, quantity: l.quantity, rate: l.rate, note: l.note, ...madeBy(ctx) });
  }
  const saved = await getRequisition(ctx, savedId);
  await auditModule(ctx, AUDIT_ACTIONS.REQUISITION_SAVED, 'purchase_requisition', savedId, { code: saved.code, title: body.title, lines: body.lines.length });
  return saved;
}
/** Sends a request for approval; one below the company's limit is approved at once. */
export async function submitRequisition(ctx: ModuleCtx, id: string, body: VersionBody): Promise<RequisitionDetail> {
  const r = found(await repo.findRequisition(ctx, id));
  assertRecordVersion(r.version, body.version);
  assertState(r.status === 'draft');
  const { autoApproveBelow } = await getSettings(ctx);
  // A line without an estimate could cost anything, so it never slips under the limit.
  const priced = (await repo.listRequisitionLines(ctx, id)).every((l) => l.rate !== null);
  const status = autoApproveBelow && priced && new Decimal(r.estimate).lt(autoApproveBelow) ? 'approved' : 'submitted';
  await updateRow(ctx, 'purchase_requisitions', id, { status, ...changedBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.REQUISITION_SUBMITTED, 'purchase_requisition', id, { code: r.code, status });
  return getRequisition(ctx, id);
}
export async function decideRequisition(ctx: ModuleCtx, id: string, body: RequisitionDecisionBody): Promise<RequisitionDetail> {
  const r = found(await repo.findRequisition(ctx, id));
  assertRecordVersion(r.version, body.version);
  assertState(r.status === 'submitted');
  if (r.requestedById === ctx.actor.userId && !(await getSettings(ctx)).allowSelfApproval) throw new AppError('REQUISITION_OWN_APPROVAL');
  const status = body.approve ? 'approved' : 'rejected';
  await updateRow(ctx, 'purchase_requisitions', id, { status, decided_by: ctx.actor.userId, decided_at: new Date(), decision_reason: body.reason, ...changedBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.REQUISITION_DECIDED, 'purchase_requisition', id, { code: r.code, status, reason: body.reason });
  return getRequisition(ctx, id);
}
export async function cancelRequisition(ctx: ModuleCtx, id: string, body: ReasonBody): Promise<RequisitionDetail> {
  const r = found(await repo.findRequisition(ctx, id));
  assertRecordVersion(r.version, body.version);
  assertState(r.status !== 'cancelled');
  if ((await repo.listRequisitionLines(ctx, id)).some((l) => l.orderId)) throw new AppError('REQUISITION_ALREADY_ORDERED');
  await updateRow(ctx, 'purchase_requisitions', id, { status: 'cancelled', decided_by: ctx.actor.userId, decided_at: new Date(), decision_reason: body.reason, ...changedBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.REQUISITION_CANCELLED, 'purchase_requisition', id, { code: r.code, reason: body.reason });
  return getRequisition(ctx, id);
}
/** An approved request becomes a draft purchase order; its own issue step and approval levels still apply. */
export async function orderRequisition(ctx: ModuleCtx, id: string, body: RequisitionOrderBody): Promise<{ id: string }> {
  requirePermission(ctx, 'purchase.create');
  await purchaseOrders.assertFeature(ctx);
  await lockOn(ctx, `requisition:${id}`);
  const r = found(await repo.findRequisition(ctx, id));
  if (r.status === 'ordered') throw new AppError('REQUISITION_ALREADY_ORDERED');
  assertState(r.status === 'approved');
  const all = await repo.listRequisitionLines(ctx, id);
  const lines = body.lineIds.length > 0 ? all.filter((l) => body.lineIds.includes(l.id)) : all.filter((l) => !l.orderId);
  if (lines.length < new Set(body.lineIds).size) throw fieldError('lineIds', 'NOT_FOUND');
  if (lines.some((l) => l.orderId)) throw new AppError('REQUISITION_ALREADY_ORDERED');
  const { id: orderId } = await purchaseDocuments.createDraft(ctx, purchaseOrders.PURCHASE_ORDER_SPEC, {
    date: await today(ctx),
    supplierId: body.supplierId,
    supplierReference: r.code,
    lines: lines.map((l) => ({ itemId: l.itemId, quantity: l.quantity, rate: l.rate ?? '0', description: l.note })),
    ...(r.neededBy && r.neededBy >= (await today(ctx)) ? { expectedDate: r.neededBy } : {}),
  });
  await repo.setLinesOrder(ctx, lines.map((l) => l.id), orderId);
  await auditModule(ctx, AUDIT_ACTIONS.REQUISITION_ORDERED, 'purchase_requisition', id, { code: r.code, orderId, lines: lines.length });
  return { id: orderId };
}

// ------------------------------------------------------------------ receiving goods

const orderView = (o: repo.OrderRecord): OpenOrderView => ({
  id: o.id,
  number: o.number,
  date: o.date,
  supplier: { id: o.supplierId, name: o.supplierName },
  expectedOn: o.expectedOn,
  daysLate: o.daysLate,
  receivedPercent: o.receivedPercent,
  toBill: o.toBill,
});
export async function listOpenOrders(ctx: ModuleCtx, query: OpenOrderQuery) {
  const page = await repo.listOpenOrders(ctx, query, await today(ctx));
  return { ...page, data: page.data.map(orderView) };
}
export async function getOrder(ctx: ModuleCtx, id: string): Promise<ReceivableOrder> {
  const order = found(await repo.findOrder(ctx, id, await today(ctx)));
  return {
    ...orderView(order),
    godownId: order.godownId,
    lines: (await repo.listOrderLines(ctx, id)).map((l) => ({
      id: l.id,
      item: { id: l.itemId, name: l.itemName },
      unit: l.unit,
      unitFactor: l.unitFactor,
      freeToCome: Decimal.max(0, new Decimal(l.free).minus(l.freeCame)).toString(),
      ordered: l.ordered,
      accepted: l.accepted,
      billed: l.billed,
      remaining: Decimal.max(0, new Decimal(l.ordered).minus(l.accepted)).toString(),
    })),
  };
}

const receiptView = (r: repo.ReceiptRecord): GoodsReceiptView => ({
  id: r.id,
  code: r.code,
  date: r.date,
  order: { id: r.orderId, number: r.orderNumber },
  supplier: { id: r.supplierId, name: r.supplierName },
  deliveryNote: r.deliveryNote,
  rejected: r.rejected,
  status: r.status,
  version: r.version,
});
export async function listReceipts(ctx: ModuleCtx, query: RecordListQuery) {
  const page = await repo.listReceipts(ctx, query);
  return { ...page, data: page.data.map(receiptView) };
}
export async function getReceipt(ctx: ModuleCtx, id: string): Promise<GoodsReceiptDetail> {
  const r = found(await repo.findReceipt(ctx, id));
  return {
    ...receiptView(r),
    godown: r.godownId ? { id: r.godownId, name: r.godownName ?? '' } : null,
    notes: r.notes,
    voidReason: r.voidReason,
    lines: (await repo.listReceiptLines(ctx, id)).map((l) => ({ id: l.id, item: { id: l.itemId, name: l.itemName }, unit: l.unit, received: l.received, rejected: l.rejected, free: l.free, reason: l.reason, lots: l.lots })),
  };
}

export async function receiveGoods(ctx: ModuleCtx, body: GoodsReceiptBody): Promise<GoodsReceiptDetail> {
  const now = await today(ctx);
  await purchaseDocuments.lockSourceDocuments(ctx.client, ctx.companyId, [body.orderId]);
  const order = found(await repo.findOrder(ctx, body.orderId, now));
  if (!order.issued || order.closed) throw new AppError('RECEIPT_ORDER_NOT_OPEN');
  if (body.date > now || body.date < order.date) throw fieldError('date', 'DATE_RANGE_INVALID');
  // An order from before this feature was switched on may have come in with its bill already.
  if ((await repo.activeReceiptOrders(ctx, [order.id])).length === 0) {
    if (await repo.billedIntoStock(ctx, order.id)) throw new AppError('RECEIPT_ORDER_BILLED');
    await repo.setReceiptOrder(ctx, order.id, true, ctx.actor.userId);
  }
  const { quantityTolerance } = await getSettings(ctx);
  const open = new Map((await repo.listOrderLines(ctx, order.id)).map((l) => [l.id, l]));
  const seen = new Set<string>();
  const lines = body.lines.flatMap((l, i) => {
    const line = open.get(l.orderLineId);
    if (!line || seen.has(l.orderLineId)) throw fieldError(`lines.${i}.orderLineId`, 'NOT_FOUND');
    seen.add(l.orderLineId);
    const accepted = new Decimal(l.received).minus(l.rejected);
    const limit = new Decimal(line.ordered).times(new Decimal(quantityTolerance).div(100).plus(1));
    if (accepted.plus(line.accepted).gt(limit)) throw fieldError(`lines.${i}.received`, 'TOO_LARGE');
    const left = { quantity: Decimal.max(0, new Decimal(line.ordered).minus(line.accepted)), free: new Decimal(line.free).minus(line.freeCame) };
    const free = l.free ?? (accepted.gt(0) ? freeShare({ quantity: line.ordered, freeQuantity: line.free }, accepted, left) : '0');
    if (new Decimal(free).gt(Decimal.max(0, left.free))) throw fieldError(`lines.${i}.free`, 'TOO_LARGE');
    const stock = stockQuantityOf({ quantity: accepted.toString(), freeQuantity: free, unitFactor: line.unitFactor });
    return Number(l.received) > 0 ? [{ ...l, line, free, stock }] : [];
  });
  // The batches of what was accepted; rejected goods never enter stock.
  const lots = await inventory.cleanLots(ctx, lines.map((l) => ({ itemId: l.line.itemId, quantity: l.stock.toFixed(4), lots: l.lots })));
  const godownId = body.godownId ?? order.godownId ?? (await inventory.getDefaultGodown(ctx))?.id ?? null;
  const code = await nextCode(ctx, 'GR');
  const id = await insertRow(ctx, 'goods_receipts', { code, order_id: order.id, received_on: body.date, delivery_note: body.deliveryNote, godown_id: godownId, notes: body.notes, ...madeBy(ctx) });
  const movements = [];
  for (const [i, l] of lines.entries()) {
    const lineId = await insertRow(ctx, 'goods_receipt_lines', {
      lots: JSON.stringify(lots[i]), receipt_id: id, order_line_id: l.orderLineId, received: l.received, rejected: l.rejected, free_quantity: l.free, reason: l.reason, ...madeBy(ctx) });
    const place = body.godownId ?? l.line.godownId ?? godownId;
    if (l.stock.gt(0) && place) movements.push({ itemId: l.line.itemId, godownId: place, direction: 'in' as const, kind: 'purchase_in' as const, quantity: l.stock.toFixed(4), unitCost: l.line.unitCost, sourceLineId: lineId, lots: lots[i]! });
  }
  // Rejected goods go back to the supplier and never enter stock.
  if (movements.length > 0 && (await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'inventory'))) await inventory.recordMovements(ctx, SOURCE(id), { date: body.date, lines: movements });
  await auditModule(ctx, AUDIT_ACTIONS.GOODS_RECEIVED, 'goods_receipt', id, { code, order: order.number, date: body.date, lines: lines.length });
  return getReceipt(ctx, id);
}
export async function voidReceipt(ctx: ModuleCtx, id: string, body: ReasonBody): Promise<GoodsReceiptDetail> {
  const r = found(await repo.findReceipt(ctx, id));
  await purchaseDocuments.lockSourceDocuments(ctx.client, ctx.companyId, [r.orderId]);
  assertRecordVersion(r.version, body.version);
  assertState(r.status === 'posted');
  await inventory.voidMovements(ctx, SOURCE(id), body.reason);
  await updateRow(ctx, 'goods_receipts', id, { status: 'voided', void_reason: body.reason, ...changedBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.GOODS_RECEIPT_VOIDED, 'goods_receipt', id, { code: r.code, reason: body.reason });
  return getReceipt(ctx, id);
}
/** A draft bill for what was accepted and is on no bill yet. */
export async function billReceived(ctx: ModuleCtx, orderId: string): Promise<{ id: string }> {
  requirePermission(ctx, 'purchase.create');
  await purchaseDocuments.lockSourceDocuments(ctx.client, ctx.companyId, [orderId]);
  found(await repo.findOrder(ctx, orderId, await today(ctx)));
  const lines = (await repo.listOrderLines(ctx, orderId)).flatMap((l) => {
    const quantity = Decimal.min(l.accepted, l.ordered).minus(l.billed);
    return quantity.gt(0) ? [{ lineId: l.id, quantity: quantity.toString() }] : [];
  });
  if (lines.length === 0) throw new AppError('NOTHING_TO_BILL');
  const bill = await convert(ctx, { sources: [{ documentId: orderId, lines }] });
  return { id: bill.id };
}

// ------------------------------------------------------------------ checking a bill

const matchView = (m: repo.MatchRecord): BillMatchView => ({
  id: m.id,
  number: m.number,
  supplierBillNumber: m.supplierBillNumber,
  date: m.date,
  supplier: { id: m.supplierId, name: m.supplierName },
  total: m.total,
  posted: m.posted,
  status: !m.different ? 'matched' : m.acceptedReason ? 'accepted' : 'difference',
  acceptedReason: m.different ? m.acceptedReason : null,
  lines: m.lines.map((l) => ({
    id: l.id,
    item: { id: l.itemId, name: l.itemName },
    ordered: l.ordered,
    accepted: l.accepted,
    billed: l.billed,
    orderRate: l.orderRate,
    billRate: l.billRate,
    issues: [...(l.notReceived ? (['not_received'] as const) : []), ...(l.overOrdered ? (['over_ordered'] as const) : []), ...(l.rate ? (['rate'] as const) : [])],
  })),
});
export async function listMatches(ctx: ModuleCtx, query: BillMatchQuery) {
  requirePermission(ctx, 'purchase.view');
  const page = await repo.listMatches(ctx, await getSettings(ctx), query);
  return { ...page, data: page.data.map(matchView) };
}
export async function acceptDifference(ctx: ModuleCtx, billId: string, body: BillMatchAcceptBody): Promise<BillMatchView> {
  const settings = await getSettings(ctx);
  const match = found(await repo.findMatch(ctx, settings, billId));
  assertState(match.different);
  await repo.saveAcceptance(ctx, billId, match.signature, body.reason, ctx.actor.userId);
  await auditModule(ctx, AUDIT_ACTIONS.BILL_DIFFERENCE_ACCEPTED, 'purchase_document', billId, { number: match.number ?? match.supplierBillNumber, reason: body.reason });
  return matchView(found(await repo.findMatch(ctx, settings, billId)));
}

export const supplierScores = async (ctx: ModuleCtx, query: SupplierScoreQuery): Promise<{ data: SupplierScoreRow[] }> => ({
  data: (await repo.supplierScores(ctx, query)).map(({ supplierId, supplierName, ...r }) => ({ supplier: { id: supplierId, name: supplierName }, ...r })),
});

/**
 * With this feature on, an order is received apart from its bill: the receipt moves the stock and the bill does not.
 * When the feature is off, an order nothing was received on goes back to being received by its bill.
 */
const enabled = (ctx: ModuleCtx) => settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'procurement');
registerGoodsReceiptHook({
  async orderIssued(ctx, orderId) {
    if (await enabled(ctx)) await repo.setReceiptOrder(ctx, orderId, true, ctx.actor.userId);
  },
  async orderVoiding(ctx, orderId) {
    if (await repo.hasReceipts(ctx, orderId)) throw new AppError('RECEIPT_ORDER_HAS_GOODS');
  },
  async billPosting(ctx, billId, orderIds) {
    const active = orderIds.length > 0 ? await repo.activeReceiptOrders(ctx, orderIds) : [];
    if (active.length === 0) return new Set();
    if (await enabled(ctx)) {
      const settings = await getSettings(ctx);
      const match = settings.holdBills ? await repo.findMatch(ctx, settings, billId) : null;
      if (match?.different && !match.acceptedReason) throw new AppError('BILL_MATCH_DIFFERENCE');
      return new Set(active);
    }
    const apart = new Set<string>();
    for (const orderId of active) {
      if (await repo.hasReceipts(ctx, orderId)) apart.add(orderId);
      else await repo.setReceiptOrder(ctx, orderId, false, ctx.actor.userId);
    }
    return apart;
  },
});
