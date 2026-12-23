import {
  JOB_RETURN_YEARS,
  type JobChallan,
  type JobFinishBody,
  type JobGoodsBody,
  type JobMoveKind,
  type JobOrderBody,
  type JobOrderDetail,
  type JobOrderListQuery,
  type JobOrderUpdateBody,
  type JobOrderView,
  type JobOutList,
  type JobOutQuery,
  type JobRegister,
  type JobRegisterQuery,
  type LotPick,
  type ProductionUndoBody,
  type ReasonBody,
  type VersionBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './job-work.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { assertRecordVersion, assertState, auditModule, fieldError, found, insertRow, money, nextCode, updateRow, type ModuleCtx } from '../../common/module-kit.js';
import { canSeeCost } from '../../common/value-visibility.js';
import * as accounting from '../accounting/accounting.service.js';
import * as inventory from '../inventory/inventory.service.js';
import * as masters from '../masters/masters.service.js';
import * as tenancy from '../tenancy/tenancy.service.js';

/**
 * Job work. How each step moves our stock:
 *
 *   side      step      stock
 *   sent      material  our store -> the store "With job workers"; no change in value
 *   sent      return    the same way back
 *   sent      finish    material used or lost leaves that store; finished goods come in at material cost + work charge
 *   received  any       nothing: the goods are the customer's, only quantities are kept here
 *   received  finish    our own material used on the job leaves our store
 *
 * Like all stock movements in this product, none of them posts an entry. The job worker's bill and the customer's
 * invoice are entered as an ordinary purchase bill and sales invoice.
 */
const SOURCE = (id: string) => ({ module: 'job_work', type: 'job_move', id });
inventory.registerStockSource('job_move', { ownerModule: 'job_work', documentNumbers: repo.moveNumbers, partyNames: repo.moveParties });

type ItemRecord = Awaited<ReturnType<typeof masters.getItemsByIds>>[number];
const changedBy = (ctx: ModuleCtx) => ({ updated_by: ctx.actor.userId });
const madeBy = (ctx: ModuleCtx) => ({ created_by: ctx.actor.userId, updated_by: ctx.actor.userId });
const seesCost = (ctx: ModuleCtx): boolean => canSeeCost(ctx.permissions as ReadonlySet<string>);
const today = async (ctx: ModuleCtx): Promise<string> => (await accounting.resolveReadDate(ctx, undefined)).today;
const plus = (rows: Decimal.Value[]): Decimal => rows.reduce<Decimal>((sum, v) => sum.plus(v), new Decimal(0));
const defaultStore = async (ctx: ModuleCtx): Promise<string> => found(await inventory.getDefaultGodown(ctx)).id;

// ------------------------------------------------------------------ orders

const orderView = (o: repo.OrderRecord): JobOrderView => ({
  id: o.id,
  code: o.code,
  side: o.side,
  party: { id: o.partyId, name: o.partyName },
  item: { id: o.itemId, name: o.itemName },
  unit: o.unit,
  quantity: o.quantity,
  finished: o.finished,
  status: o.status,
  dueOn: o.dueOn,
  late: o.late,
  version: o.version,
});
export async function listOrders(ctx: ModuleCtx, query: JobOrderListQuery) {
  const page = await repo.listOrders(ctx, query, await today(ctx));
  return { ...page, data: page.data.map(orderView) };
}

export async function getOrder(ctx: ModuleCtx, id: string): Promise<JobOrderDetail> {
  const now = await today(ctx);
  const o = found(await repo.findOrder(ctx, id, now));
  const materials = await repo.listMaterials(ctx, id);
  const moves = await repo.listMoves(ctx, id);
  const onHand = new Map((await inventory.quantityOnHand(ctx, { itemIds: materials.map((m) => m.itemId), asOf: now, godownId: o.fromGodownId ?? (await defaultStore(ctx)) })).map((r) => [r.itemId, r.quantity]));
  const lots = await inventory.lotsEnabled(ctx);
  const sees = seesCost(ctx);
  const finishes = moves.filter((m) => m.kind === 'finish');
  const charge = plus(finishes.map((m) => m.charge));
  const materialCost = plus(finishes.flatMap((m) => m.lines.filter((l) => l.role !== 'product').map((l) => money(plus([l.quantity, l.lost]).times(l.unitCost)))));
  return {
    ...orderView(o),
    rate: sees ? o.rate : null,
    fromGodownId: o.fromGodownId,
    toGodownId: o.toGodownId,
    awayGodownId: o.side === 'sent' ? await inventory.getJobWorkGodown(ctx, false) : null,
    notes: o.notes,
    cancelReason: o.cancelReason,
    tracking: lots ? o.tracking : 'none',
    tracksExpiry: lots && o.tracksExpiry,
    delivered: o.delivered,
    ready: o.side === 'received' ? new Decimal(o.finished).minus(o.delivered).toString() : '0',
    materials: materials.map(({ itemId, itemName, ...m }) => ({ ...m, item: { id: itemId, name: itemName }, tracking: lots ? m.tracking : 'none', onHand: new Decimal(onHand.get(itemId) ?? 0).toString() })),
    cost: sees
      ? { materials: money(materialCost), charge: money(charge), perUnit: o.side === 'sent' && Number(o.finished) > 0 ? money(materialCost.plus(charge).div(o.finished)) : null }
      : null,
    moves: moves.map((m, i) => ({
      id: m.id,
      kind: m.kind,
      date: m.date,
      challanNumber: m.challanNumber,
      reference: m.reference,
      note: m.note,
      charge: sees ? m.charge : null,
      latest: i === 0,
      lines: m.lines.map((l) => ({ role: l.role, item: { id: l.itemId, name: l.itemName }, unit: l.unit, quantity: l.quantity, lost: l.lost, unitCost: sees && (o.side === 'sent' || l.role === 'own') ? money(l.unitCost) : null, lots: l.lots })),
    })),
  };
}

export async function saveOrder(ctx: ModuleCtx, id: string | null, body: JobOrderBody | JobOrderUpdateBody): Promise<JobOrderDetail> {
  const current = id ? found(await repo.findOrder(ctx, id, await today(ctx))) : null;
  if (current && 'version' in body) assertRecordVersion(current.version, body.version);
  if (current && current.status !== 'planned') throw new AppError('WORK_ORDER_STARTED');
  if (current && current.side !== body.side) throw fieldError('side', 'NOT_ALLOWED');

  const party = await masters.getParty(ctx.client, ctx.companyId, body.partyId);
  if (party.status !== 'active') throw fieldError('partyId', 'INACTIVE');
  if (party.partyType === (body.side === 'sent' ? 'customer' : 'supplier')) throw fieldError('partyId', 'NOT_ALLOWED');
  await assertGoods(ctx, [{ path: 'itemId', id: body.itemId }, ...body.materials.map((m, i) => ({ path: `materials.${i}.itemId`, id: m.itemId }))]);
  assertOnce(body.materials, 'materials');
  const godowns = [body.fromGodownId, body.toGodownId].filter((g): g is string => g !== null);
  const known = new Set((await inventory.getGodownsByIds(ctx, godowns)).filter((g) => g.status === 'active').map((g) => g.id));
  if (body.fromGodownId && !known.has(body.fromGodownId)) throw fieldError('fromGodownId', 'INACTIVE');
  if (body.toGodownId && !known.has(body.toGodownId)) throw fieldError('toGodownId', 'INACTIVE');

  const values = {
    party_id: body.partyId,
    item_id: body.itemId,
    quantity: body.quantity,
    rate: (seesCost(ctx) ? body.rate : undefined) ?? current?.rate ?? '0',
    due_on: body.dueOn,
    from_godown_id: body.fromGodownId,
    to_godown_id: body.toGodownId,
    notes: body.notes,
    ...changedBy(ctx),
  };
  let savedId = id;
  if (savedId) {
    await updateRow(ctx, 'job_orders', savedId, values);
    await repo.removeMaterials(ctx, savedId);
  } else savedId = await insertRow(ctx, 'job_orders', { code: await nextCode(ctx, 'JW'), side: body.side, ...values, created_by: ctx.actor.userId });
  for (const [i, m] of body.materials.entries()) await insertRow(ctx, 'job_order_materials', { job_order_id: savedId, line_no: i + 1, item_id: m.itemId, quantity: m.quantity, ...madeBy(ctx) });
  const saved = await getOrder(ctx, savedId);
  await auditModule(ctx, AUDIT_ACTIONS.JOB_ORDER_SAVED, 'job_order', savedId, { code: saved.code, side: saved.side, party: saved.party.name, item: saved.item.name, quantity: body.quantity });
  return saved;
}

/** Only goods that are in use can be sent, made or used. `path` points the refusal at its field. */
async function assertGoods(ctx: ModuleCtx, wanted: Array<{ path: string; id: string }>): Promise<Map<string, ItemRecord>> {
  const items = new Map((await masters.getItemsByIds(ctx.client, ctx.companyId, wanted.map((w) => w.id))).map((i) => [i.id, i]));
  for (const w of wanted) if (items.get(w.id)?.itemType !== 'goods' || items.get(w.id)?.status !== 'active') throw fieldError(w.path, 'NOT_ALLOWED');
  return items;
}
function assertOnce(lines: Array<{ itemId: string }>, path: string): void {
  lines.forEach((l, i) => {
    if (lines.findIndex((x) => x.itemId === l.itemId) !== i) throw fieldError(`${path}.${i}.itemId`, 'NOT_ALLOWED');
  });
}

export async function cancelOrder(ctx: ModuleCtx, id: string, body: ReasonBody): Promise<JobOrderDetail> {
  const o = await openOrder(ctx, id);
  assertRecordVersion(o.version, body.version);
  if (o.status !== 'planned') throw new AppError('WORK_ORDER_STARTED');
  await updateRow(ctx, 'job_orders', id, { status: 'cancelled', cancel_reason: body.reason, ...changedBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.JOB_ORDER_CANCELLED, 'job_order', id, { code: o.code, reason: body.reason });
  return getOrder(ctx, id);
}

/** Ends a job that made less than planned. Every piece of material must be accounted for first. */
export async function closeOrder(ctx: ModuleCtx, id: string, body: VersionBody): Promise<JobOrderDetail> {
  const o = await openOrder(ctx, id);
  assertRecordVersion(o.version, body.version);
  assertState(o.status === 'in_progress');
  if (!(await settled(ctx, o))) throw new AppError('JOB_GOODS_STILL_OUT');
  await updateRow(ctx, 'job_orders', id, { status: 'done', ...changedBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.JOB_ORDER_CLOSED, 'job_order', id, { code: o.code, quantity: o.quantity, finished: o.finished });
  return getOrder(ctx, id);
}

// ------------------------------------------------------------------ steps on an order

async function openOrder(ctx: ModuleCtx, id: string): Promise<repo.OrderRecord> {
  await repo.lockOrder(ctx, id);
  const o = found(await repo.findOrder(ctx, id, await today(ctx)));
  assertState(o.status === 'planned' || o.status === 'in_progress');
  return o;
}
/** Nothing is out, and a customer has all their finished goods. */
async function settled(ctx: ModuleCtx, o: repo.OrderRecord): Promise<boolean> {
  const out = (await repo.listMaterials(ctx, o.id)).some((m) => Number(m.out) > 0);
  return !out && (o.side === 'sent' || new Decimal(o.delivered).gte(o.finished));
}
/** A job is done by itself once everything ordered is finished and settled. */
async function refreshStatus(ctx: ModuleCtx, id: string): Promise<void> {
  const o = found(await repo.findOrder(ctx, id, await today(ctx)));
  const started = (await repo.listMoves(ctx, id)).length > 0;
  let status = started ? 'in_progress' : 'planned';
  if (new Decimal(o.finished).gte(o.quantity) && (await settled(ctx, o))) status = 'done';
  await updateRow(ctx, 'job_orders', id, { status, ...changedBy(ctx) });
}

interface StepLine {
  role: repo.LineRole;
  itemId: string;
  quantity: string;
  lost?: string;
  unitCost?: string;
  lots?: readonly LotPick[] | undefined;
}
interface Step {
  kind: JobMoveKind;
  date: string;
  reference: string | null;
  note: string | null;
  charge?: string;
  /** Goods leave our premises, so a delivery challan goes with them. */
  challan: boolean;
  lines: StepLine[];
}
interface Stores {
  from: string;
  to: string;
}
/** The stock movements of one line; the table at the top of this file says why. */
function movementsOf(o: repo.OrderRecord, step: Step, line: StepLine, lineId: string, ours: Stores, away: string | null): inventory.MovementLineInput[] {
  const quantity = plus([line.quantity, line.lost ?? '0']).toFixed(4);
  const base = { itemId: line.itemId, quantity, sourceLineId: lineId, ...(line.lots ? { lots: line.lots } : {}) };
  const transfer = (from: string, to: string): inventory.MovementLineInput[] => [
    { ...base, godownId: from, direction: 'out', kind: 'transfer_out' },
    { ...base, godownId: to, direction: 'in', kind: 'transfer_in', sameLotsAsPrevious: true },
  ];
  if (line.role === 'own') return [{ ...base, godownId: ours.from, direction: 'out', kind: 'production_out' }];
  if (o.side === 'received' || away === null) return [];
  if (step.kind === 'material') return transfer(ours.from, away);
  if (step.kind === 'return') return transfer(away, ours.from);
  if (line.role === 'product') return [{ ...base, godownId: ours.to, direction: 'in', kind: 'production_in', unitCost: line.unitCost ?? '0' }];
  return [{ ...base, godownId: away, direction: 'out', kind: 'production_out' }];
}
/** Records one step and moves its stock. Steps go forward in time, so each is costed after everything before it. */
async function record(ctx: ModuleCtx, o: repo.OrderRecord, step: Step): Promise<JobOrderDetail> {
  if (step.date > (await today(ctx))) throw fieldError('date', 'DATE_RANGE_INVALID');
  const [latest] = await repo.listMoves(ctx, o.id);
  if (latest && step.date < latest.date) throw fieldError('date', 'DATE_RANGE_INVALID');
  const main = await defaultStore(ctx);
  const ours = { from: o.fromGodownId ?? main, to: o.toGodownId ?? main };
  const away = o.side === 'sent' ? await inventory.getJobWorkGodown(ctx, true) : null;
  const id = await insertRow(ctx, 'job_moves', {
    job_order_id: o.id,
    step_no: await repo.nextStep(ctx, o.id),
    kind: step.kind,
    moved_on: step.date,
    challan_number: step.challan ? await nextCode(ctx, 'JC') : null,
    reference: step.reference,
    charge: step.charge ?? '0',
    note: step.note,
    ...madeBy(ctx),
  });
  const movements: inventory.MovementLineInput[] = [];
  for (const [i, l] of step.lines.entries()) {
    const lineId = await insertRow(ctx, 'job_move_lines', {
      move_id: id,
      line_no: i + 1,
      role: l.role,
      item_id: l.itemId,
      quantity: l.quantity,
      lost: l.lost ?? '0',
      unit_cost: l.unitCost ?? '0',
      lots: JSON.stringify(l.lots ?? []),
      ...madeBy(ctx),
    });
    movements.push(...movementsOf(o, step, l, lineId, ours, away));
  }
  if (movements.length > 0) {
    const moved = await inventory.recordMovements(ctx, SOURCE(id), { date: step.date, lines: movements });
    for (const [lineId, lots] of moved.lots) await repo.setLineLots(ctx, lineId, lots);
  }
  await auditModule(ctx, AUDIT_ACTIONS.JOB_GOODS_MOVED, 'job_order', o.id, { code: o.code, step: step.kind, date: step.date, lines: step.lines.map((l) => l.quantity) });
  await refreshStatus(ctx, o.id);
  return getOrder(ctx, o.id);
}

/** Our own goods at what stock says they cost that day, or their buying price when stock has no cost for them. */
async function costOf(ctx: ModuleCtx, date: string, items: Map<string, ItemRecord>): Promise<(itemId: string) => string> {
  const ids = [...items.keys()];
  const stock = new Map(ids.length > 0 ? (await inventory.valuationAsOf(ctx, { asOf: date, itemIds: ids })).rows.map((r) => [r.itemId, r.unitCost]) : []);
  return (id) => (Number(stock.get(id) ?? 0) > 0 ? stock.get(id)! : (items.get(id)?.purchaseRate ?? '0'));
}
/** Refuses to use, lose or hand back more than was given. */
function assertOut(materials: repo.MaterialRecord[], lines: Array<{ itemId: string; take: Decimal }>, path: string): void {
  lines.forEach((l, i) => {
    const m = materials.find((x) => x.itemId === l.itemId);
    if (!m) throw fieldError(`${path}.${i}.itemId`, 'NOT_ALLOWED');
    if (l.take.gt(m.out)) throw new AppError('JOB_MORE_THAN_OUT', { item: m.itemName, available: m.out }, { fieldIssues: { [`${path}.${i}.quantity`]: [{ code: 'TOO_LARGE' }] } });
  });
}

export async function moveGoods(ctx: ModuleCtx, id: string, body: JobGoodsBody): Promise<JobOrderDetail> {
  const o = await openOrder(ctx, id);
  assertOnce(body.lines, 'lines');
  const items = await assertGoods(ctx, body.lines.map((l, i) => ({ path: `lines.${i}.itemId`, id: l.itemId })));
  // Our material is valued at our cost; a customer's is not ours to value.
  const unitCost = o.side === 'sent' ? await costOf(ctx, body.date, items) : () => '0';
  const lots = o.side === 'sent' ? await inventory.cleanLots(ctx, body.lines) : [];
  if (body.kind === 'return') assertOut(await repo.listMaterials(ctx, id), body.lines.map((l) => ({ itemId: l.itemId, take: new Decimal(l.quantity) })), 'lines');
  if (body.kind === 'deliver') {
    assertState(o.side === 'received');
    const [line, ...others] = body.lines;
    if (others.length > 0 || line!.itemId !== o.itemId) throw fieldError('lines.0.itemId', 'NOT_ALLOWED');
    const ready = new Decimal(o.finished).minus(o.delivered);
    if (ready.lt(line!.quantity)) throw new AppError('JOB_MORE_THAN_OUT', { item: o.itemName, available: ready.toString() }, { fieldIssues: { 'lines.0.quantity': [{ code: 'TOO_LARGE' }] } });
  }
  return record(ctx, o, {
    kind: body.kind,
    date: body.date,
    reference: body.reference,
    note: body.note,
    challan: o.side === 'sent' ? body.kind === 'material' : body.kind !== 'material',
    lines: body.lines.map((l, i) => ({ role: body.kind === 'deliver' ? 'product' : 'material', itemId: l.itemId, quantity: l.quantity, unitCost: unitCost(l.itemId), lots: lots[i] })),
  });
}

export async function finish(ctx: ModuleCtx, id: string, body: JobFinishBody): Promise<JobOrderDetail> {
  const o = await openOrder(ctx, id);
  if (o.side === 'sent' && body.own.length > 0) throw fieldError('own', 'NOT_ALLOWED');
  assertOnce(body.used, 'used');
  assertOnce(body.own, 'own');
  const used = body.used.filter((l) => Number(l.quantity) > 0 || Number(l.lost) > 0);
  assertOut(await repo.listMaterials(ctx, id), used.map((l) => ({ itemId: l.itemId, take: plus([l.quantity, l.lost]) })), 'used');
  const items = new Map((await masters.getItemsByIds(ctx.client, ctx.companyId, used.map((l) => l.itemId))).map((i) => [i.id, i]));
  const ownItems = await assertGoods(ctx, body.own.map((l, i) => ({ path: `own.${i}.itemId`, id: l.itemId })));
  const unitCost = await costOf(ctx, body.date, o.side === 'sent' ? items : ownItems);
  const charge = (seesCost(ctx) ? body.charge : undefined) ?? money(new Decimal(o.rate).times(body.quantity));

  const lines: StepLine[] = used.map((l) => ({ role: 'material', itemId: l.itemId, quantity: l.quantity, lost: l.lost, unitCost: o.side === 'sent' ? unitCost(l.itemId) : '0' }));
  if (Number(body.quantity) > 0) {
    const materialCost = plus(lines.map((l) => plus([l.quantity, l.lost ?? '0']).times(l.unitCost ?? '0')));
    const sent = o.side === 'sent';
    lines.push({
      role: 'product',
      itemId: o.itemId,
      quantity: body.quantity,
      // Material lost on the way is part of what the good units cost.
      unitCost: sent ? materialCost.plus(charge).div(body.quantity).toDecimalPlaces(4).toFixed(4) : '0',
      lots: sent ? await inventory.lotsOfMade(ctx, { itemId: o.itemId, quantity: body.quantity, lots: body.lots }, o.code) : undefined,
    });
  }
  const ownLots = await inventory.cleanLots(ctx, body.own);
  body.own.forEach((l, i) => lines.push({ role: 'own', itemId: l.itemId, quantity: l.quantity, unitCost: unitCost(l.itemId), lots: ownLots[i] }));
  return record(ctx, o, { kind: 'finish', date: body.date, reference: body.reference, note: body.note, charge, challan: false, lines });
}

/** Takes back the newest step; the stock it moved goes back too. */
export async function undoMove(ctx: ModuleCtx, moveId: string, body: ProductionUndoBody): Promise<JobOrderDetail> {
  const move = found(await repo.findMove(ctx, moveId));
  await repo.lockOrder(ctx, move.orderId);
  const [newest] = await repo.listMoves(ctx, move.orderId);
  if (newest?.id !== moveId) throw new AppError('PRODUCTION_UNDO_LATEST_ONLY');
  await inventory.voidMovements(ctx, SOURCE(moveId), body.reason);
  await updateRow(ctx, 'job_moves', moveId, { voided_at: new Date(), void_reason: body.reason, ...changedBy(ctx) });
  await refreshStatus(ctx, move.orderId);
  await auditModule(ctx, AUDIT_ACTIONS.JOB_STEP_UNDONE, 'job_order', move.orderId, { step: move.kind, date: move.date, reason: body.reason });
  return getOrder(ctx, move.orderId);
}

// ------------------------------------------------------------------ papers and reports

/** What the printed challan says. Only for a step on which goods left our premises. */
export async function getChallan(ctx: ModuleCtx, moveId: string): Promise<JobChallan> {
  const move = found(await repo.findMove(ctx, moveId));
  const number = found(move.challanNumber);
  if (move.kind === 'finish') throw new AppError('MODULE_STATE_INVALID');
  const o = found(await repo.findOrder(ctx, move.orderId, move.date));
  const company = await tenancy.getCompanyTaxProfile(ctx.client, ctx.companyId);
  const { address } = await tenancy.getCompanyDeductorProfile(ctx.client, ctx.companyId);
  const party = await masters.getParty(ctx.client, ctx.companyId, o.partyId);
  const priced = o.side === 'sent' && seesCost(ctx);
  const lines = move.lines.map((l) => ({ name: l.itemName, hsnCode: l.hsnCode, unit: l.unit, quantity: l.quantity, lots: l.lots, value: priced ? money(new Decimal(l.quantity).times(l.unitCost)) : null }));
  return {
    number,
    date: move.date,
    side: o.side,
    kind: move.kind,
    orderCode: o.code,
    from: { name: company.name, address, gstin: company.gstin, stateCode: company.stateCode },
    to: { name: party.legalName ?? party.name, address: [party.addressLine1, party.addressLine2, party.city, party.pincode].filter(Boolean).join(', '), gstin: party.gstin, stateCode: party.stateCode },
    note: move.note,
    lines,
    total: priced ? money(plus(lines.map((l) => l.value ?? '0'))) : null,
  };
}

/** The last day for goods sent on `day` to be back: the day before the same date, `JOB_RETURN_YEARS` later. */
export function returnBy(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + JOB_RETURN_YEARS);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
export async function listOut(ctx: ModuleCtx, { side }: JobOutQuery): Promise<JobOutList> {
  const now = await today(ctx);
  const priced = side === 'sent' && seesCost(ctx);
  const rows = await repo.stillOut(ctx, side);
  return {
    rows: rows.map((r) => {
      const last = returnBy(r.since);
      return {
        order: { id: r.orderId, code: r.code },
        party: { id: r.partyId, name: r.partyName },
        item: { id: r.itemId, name: r.itemName },
        unit: r.unit,
        quantity: r.quantity,
        since: r.since,
        returnBy: last,
        daysLeft: Math.round((Date.parse(last) - Date.parse(now)) / 86_400_000),
        value: priced ? r.value : null,
      };
    }),
    totalValue: priced ? money(plus(rows.map((r) => r.value))) : null,
  };
}
export async function register(ctx: ModuleCtx, query: JobRegisterQuery): Promise<JobRegister> {
  const rows = await repo.register(ctx, query);
  return {
    rows: rows.map(({ orderId, code, partyId, partyName, itemId, itemName, ...r }) => ({ ...r, order: { id: orderId, code }, party: { id: partyId, name: partyName }, item: { id: itemId, name: itemName } })),
  };
}
