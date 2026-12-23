import type {
  LotPick,
  LotPickView,
  FinishBody,
  MaterialMoveBody,
  ProductionReport,
  ProductionReportQuery,
  ProductionUndoBody,
  ReasonBody,
  RecipeBody,
  RecipeDetail,
  RecipeUpdateBody,
  RecipeView,
  RecordListQuery,
  WorkOrderBody,
  WorkOrderDetail,
  WorkOrderListQuery,
  WorkOrderUpdateBody,
  WorkOrderView,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import * as repo from './manufacturing.repository.js';
import { extraCostFor, findLoop, materialShare, neededFor, rollUp, unitCostOf, type UnitCost } from './manufacturing.rules.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { assertRecordVersion, assertState, auditModule, fieldError, found, insertRow, lockOn, money, nextCode, updateRow, type ModuleCtx } from '../../common/module-kit.js';
import { canSeeCost } from '../../common/value-visibility.js';
import * as accounting from '../accounting/accounting.service.js';
import * as inventory from '../inventory/inventory.service.js';
import * as masters from '../masters/masters.service.js';

/**
 * Manufacturing. A work order takes materials out of stock at their stock cost and brings finished goods in at what they
 * cost to make. Like every stock movement in this product it posts no entry: stock value reaches the books through
 * closing stock, and wages and power are already there as expenses.
 */
const SOURCE = (id: string) => ({ module: 'manufacturing', type: 'production_move', id });
inventory.registerStockSource('production_move', { ownerModule: 'manufacturing', documentNumbers: repo.moveNumbers });

const changedBy = (ctx: ModuleCtx) => ({ updated_by: ctx.actor.userId });
const madeBy = (ctx: ModuleCtx) => ({ created_by: ctx.actor.userId, updated_by: ctx.actor.userId });
const seesCost = (ctx: ModuleCtx): boolean => canSeeCost(ctx.permissions as ReadonlySet<string>);
const today = async (ctx: ModuleCtx): Promise<string> => (await accounting.resolveReadDate(ctx, undefined)).today;

// ------------------------------------------------------------------ recipes

/** Unit cost of any item today: stock cost, else its recipe, else its buying price. */
async function costBook(ctx: ModuleCtx): Promise<{ recipes: Map<string, repo.RecipeRecord>; of: (itemId: string) => UnitCost; made: (itemId: string) => UnitCost }> {
  const recipes = new Map((await repo.activeRecipes(ctx)).map((r) => [r.itemId, r]));
  const ids = [...new Set([...recipes.values()].flatMap((r) => r.lines.map((l) => l.itemId)))];
  const stock = new Map(ids.length > 0 ? (await inventory.valuationAsOf(ctx, { asOf: await today(ctx), itemIds: ids })).rows.map((r) => [r.itemId, r.unitCost]) : []);
  const bought = new Map((await masters.getItemsByIds(ctx.client, ctx.companyId, ids)).map((i) => [i.id, i.purchaseRate]));
  const priceOf = (id: string): string | null => {
    const inStock = stock.get(id);
    if (inStock && Number(inStock) > 0) return inStock;
    return recipes.has(id) ? null : (bought.get(id) ?? null);
  };
  // `made` ignores the item's own stock price: a recipe page shows what making it costs, not what the last batch did.
  return { recipes, made: (id) => rollUp(recipes, (x) => (x === id ? null : priceOf(x)), id), of: (id) => rollUp(new Map([...recipes].filter(([key]) => key !== id || priceOf(id) === null)), priceOf, id) };
}
const recipeView = (ctx: ModuleCtx, r: repo.RecipeRecord, unit: UnitCost | null): RecipeView => ({
  id: r.id,
  item: { id: r.itemId, name: r.itemName },
  unit: r.unit,
  makes: r.makes,
  materials: r.lines.length,
  active: r.active,
  unitCost: seesCost(ctx) && unit ? money(unit.cost) : null,
  version: r.version,
});
export async function listRecipes(ctx: ModuleCtx, query: RecordListQuery) {
  const page = await repo.listRecipes(ctx, query);
  const book = seesCost(ctx) ? await costBook(ctx) : null;
  return { ...page, data: page.data.map((r) => recipeView(ctx, r, r.active && book ? book.made(r.itemId) : null)) };
}
export async function getRecipe(ctx: ModuleCtx, id: string): Promise<RecipeDetail> {
  const r = found(await repo.findRecipe(ctx, id));
  const book = await costBook(ctx);
  const unit = r.active ? book.made(r.itemId) : null;
  const sees = seesCost(ctx);
  return {
    ...recipeView(ctx, r, unit),
    extraCost: sees ? r.extraCost : null,
    notes: r.notes,
    costMissing: sees && unit !== null && unit.missing,
    lines: r.lines.map((l) => {
      const cost = book.of(l.itemId).cost;
      return {
        id: l.id,
        item: { id: l.itemId, name: l.itemName },
        unit: l.unit,
        quantity: l.quantity,
        wastePercent: l.wastePercent,
        recipeId: book.recipes.get(l.itemId)?.id ?? null,
        unitCost: sees ? money(cost) : null,
        cost: sees ? money(cost.times(neededFor({ makes: '1' }, l, 1))) : null,
      };
    }),
  };
}
export async function saveRecipe(ctx: ModuleCtx, id: string | null, body: RecipeBody | RecipeUpdateBody): Promise<RecipeDetail> {
  // Two recipes saved at once could each be fine and still form a loop together.
  await lockOn(ctx, 'recipes');
  const current = id ? found(await repo.findRecipe(ctx, id)) : null;
  if (current && 'version' in body) assertRecordVersion(current.version, body.version);
  if (current && current.itemId !== body.itemId) throw fieldError('itemId', 'NOT_ALLOWED');
  const items = new Map((await masters.getItemsByIds(ctx.client, ctx.companyId, [body.itemId, ...body.lines.map((l) => l.itemId)])).map((i) => [i.id, i]));
  const usable = (itemId: string) => items.get(itemId)?.itemType === 'goods' && items.get(itemId)?.status === 'active';
  if (!usable(body.itemId)) throw fieldError('itemId', 'NOT_ALLOWED');
  body.lines.forEach((l, i) => {
    if (!usable(l.itemId)) throw fieldError(`lines.${i}.itemId`, 'NOT_ALLOWED');
    if (body.lines.findIndex((x) => x.itemId === l.itemId) !== i) throw fieldError(`lines.${i}.itemId`, 'NOT_ALLOWED');
  });
  const itemName = items.get(body.itemId)!.name;
  if (body.active) {
    const recipes = new Map((await repo.activeRecipes(ctx)).map((r) => [r.itemId, r]));
    if ((recipes.get(body.itemId)?.id ?? id) !== id) throw new AppError('RECIPE_EXISTS', { item: itemName });
    const loop = findLoop(recipes, body.itemId, body.lines.map((l) => l.itemId));
    if (loop) throw new AppError('RECIPE_LOOP', { item: items.get(loop)!.name });
  }
  const extraCost = (seesCost(ctx) ? body.extraCost : undefined) ?? current?.extraCost ?? '0';
  const values = { makes: body.makes, extra_cost: extraCost, active: body.active, notes: body.notes, ...changedBy(ctx) };
  let savedId = id;
  if (savedId) {
    await updateRow(ctx, 'recipes', savedId, values);
    await repo.removeRecipeLines(ctx, savedId);
  } else savedId = await insertRow(ctx, 'recipes', { item_id: body.itemId, ...values, created_by: ctx.actor.userId });
  for (const [i, l] of body.lines.entries()) await insertRow(ctx, 'recipe_lines', { recipe_id: savedId, line_no: i + 1, item_id: l.itemId, quantity: l.quantity, waste_percent: l.wastePercent, ...madeBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.RECIPE_SAVED, 'recipe', savedId, { item: itemName, materials: body.lines.length, active: body.active });
  return getRecipe(ctx, savedId);
}

// ------------------------------------------------------------------ work orders

const orderView = (w: repo.WorkOrderRecord): WorkOrderView => ({
  id: w.id,
  code: w.code,
  item: { id: w.itemId, name: w.itemName },
  unit: w.unit,
  quantity: w.quantity,
  made: w.made,
  status: w.status,
  dueOn: w.dueOn,
  late: w.late,
  version: w.version,
});
export async function listOrders(ctx: ModuleCtx, query: WorkOrderListQuery) {
  const page = await repo.listOrders(ctx, query, await today(ctx));
  return { ...page, data: page.data.map(orderView) };
}

const plus = (rows: string[]): Decimal => rows.reduce((sum, v) => sum.plus(v), new Decimal(0));
export async function getOrder(ctx: ModuleCtx, id: string): Promise<WorkOrderDetail> {
  const now = await today(ctx);
  const w = found(await repo.findOrder(ctx, id, now));
  const [materials, moves, book] = [await repo.listMaterials(ctx, id), await repo.listMoves(ctx, id), await costBook(ctx)];
  const ids = materials.map((m) => m.itemId);
  const onHand = new Map((await inventory.quantityOnHand(ctx, { itemIds: ids, asOf: now, ...(w.fromGodownId ? { godownId: w.fromGodownId } : {}) })).map((r) => [r.itemId, r.quantity]));
  const sees = seesCost(ctx);
  const used = plus(materials.map((m) => m.cost));
  const absorbed = plus(moves.map((m) => m.absorbed));
  const finished = moves.filter((m) => m.kind === 'finish');
  const extra = plus(finished.map((m) => m.extraCost));
  const madeCost = plus(finished.flatMap((m) => m.lines.filter((l) => l.itemId === w.itemId).map((l) => money(new Decimal(l.quantity).times(l.unitCost)))));
  const left = Decimal.max(new Decimal(w.quantity).minus(w.made).minus(w.scrapped), 0);
  const isOpen = w.status === 'planned' || w.status === 'in_progress';
  return {
    ...orderView(w),
    recipeId: w.recipeId,
    scrapped: w.scrapped,
    fromGodownId: w.fromGodownId,
    toGodownId: w.toGodownId,
    notes: w.notes,
    cancelReason: w.cancelReason,
    plannedExtraCost: sees ? extraCostFor({ makes: w.quantity, extraCost: w.extraCost }, left) : null,
    cost: sees
      ? {
          planned: money(plus(materials.map((m) => money(book.of(m.itemId).cost.times(m.planned)))).plus(w.extraCost)),
          materials: money(used),
          extra: money(extra),
          inProgress: isOpen ? money(used.minus(absorbed)) : '0.00',
          perUnit: Number(w.made) > 0 ? money(madeCost.div(w.made)) : null,
        }
      : null,
    materials: materials.map((m) => {
      const need = Decimal.max(new Decimal(m.planned).minus(m.used), 0);
      const have = onHand.get(m.itemId) ?? '0';
      return {
        item: { id: m.itemId, name: m.itemName },
        unit: m.unit,
        planned: m.planned,
        used: m.used,
        onHand: new Decimal(have).toString(),
        short: isOpen ? Decimal.max(need.minus(have), 0).toString() : '0',
        recipeId: book.recipes.get(m.itemId)?.id ?? null,
      };
    }),
    moves: moves.map((m, i) => ({
      id: m.id,
      kind: m.kind,
      date: m.date,
      note: m.note,
      scrapped: m.scrapped,
      extraCost: sees ? m.extraCost : null,
      latest: i === 0,
      lines: m.lines.map((l) => ({ item: { id: l.itemId, name: l.itemName }, unit: l.unit, quantity: l.quantity, unitCost: sees ? money(l.unitCost) : null })),
    })),
  };
}
export async function saveOrder(ctx: ModuleCtx, id: string | null, body: WorkOrderBody | WorkOrderUpdateBody): Promise<WorkOrderDetail> {
  const current = id ? found(await repo.findOrder(ctx, id, await today(ctx))) : null;
  if (current && 'version' in body) assertRecordVersion(current.version, body.version);
  if (current && current.status !== 'planned') throw new AppError('WORK_ORDER_STARTED');
  const recipe = found(await repo.findRecipe(ctx, body.recipeId));
  if (!recipe.active) throw fieldError('recipeId', 'INACTIVE');
  const godowns = [body.fromGodownId, body.toGodownId].filter((g): g is string => g !== null);
  const known = new Set((await inventory.getGodownsByIds(ctx, godowns)).filter((g) => g.status === 'active').map((g) => g.id));
  if (body.fromGodownId && !known.has(body.fromGodownId)) throw fieldError('fromGodownId', 'INACTIVE');
  if (body.toGodownId && !known.has(body.toGodownId)) throw fieldError('toGodownId', 'INACTIVE');
  const values = {
    recipe_id: recipe.id,
    item_id: recipe.itemId,
    quantity: body.quantity,
    extra_cost: extraCostFor(recipe, body.quantity),
    due_on: body.dueOn,
    from_godown_id: body.fromGodownId,
    to_godown_id: body.toGodownId,
    notes: body.notes,
    ...changedBy(ctx),
  };
  let savedId = id;
  if (savedId) {
    await updateRow(ctx, 'work_orders', savedId, values);
    await repo.removeOrderMaterials(ctx, savedId);
  } else savedId = await insertRow(ctx, 'work_orders', { code: await nextCode(ctx, 'WO'), ...values, created_by: ctx.actor.userId });
  // The order keeps the recipe as it is now: a later change to the recipe leaves it alone.
  for (const [i, l] of recipe.lines.entries()) await insertRow(ctx, 'work_order_materials', { work_order_id: savedId, line_no: i + 1, item_id: l.itemId, quantity: neededFor(recipe, l, body.quantity), ...madeBy(ctx) });
  const saved = await getOrder(ctx, savedId);
  await auditModule(ctx, AUDIT_ACTIONS.WORK_ORDER_SAVED, 'work_order', savedId, { code: saved.code, item: saved.item.name, quantity: body.quantity });
  return saved;
}
export async function cancelOrder(ctx: ModuleCtx, id: string, body: ReasonBody): Promise<WorkOrderDetail> {
  const w = await openOrder(ctx, id);
  assertRecordVersion(w.version, body.version);
  if (w.status !== 'planned') throw new AppError('WORK_ORDER_STARTED');
  await updateRow(ctx, 'work_orders', id, { status: 'cancelled', cancel_reason: body.reason, ...changedBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.WORK_ORDER_CANCELLED, 'work_order', id, { code: w.code, reason: body.reason });
  return getOrder(ctx, id);
}

// ------------------------------------------------------------------ steps on an order

async function openOrder(ctx: ModuleCtx, id: string): Promise<repo.WorkOrderRecord> {
  await repo.lockOrder(ctx, id);
  const w = found(await repo.findOrder(ctx, id, await today(ctx)));
  assertState(w.status === 'planned' || w.status === 'in_progress');
  return w;
}
interface Step {
  kind: 'issue' | 'return' | 'finish';
  date: string;
  note: string | null;
  scrapped?: string;
  extraCost?: string;
  absorbed?: string;
  lines: Array<{ itemId: string; quantity: string; unitCost: string; byproduct?: boolean; lots?: readonly LotPick[] }>;
}
/** Records one step and moves its stock. Steps go forward in time, so each is costed after everything before it. */
async function record(ctx: ModuleCtx, w: repo.WorkOrderRecord, step: Step): Promise<string> {
  if (step.date > (await today(ctx))) throw fieldError('date', 'DATE_RANGE_INVALID');
  const [latest] = await repo.listMoves(ctx, w.id);
  if (latest && step.date < latest.date) throw fieldError('date', 'DATE_RANGE_INVALID');
  const godownId = (step.kind === 'finish' ? w.toGodownId : w.fromGodownId) ?? found(await inventory.getDefaultGodown(ctx)).id;
  const id = await insertRow(ctx, 'production_moves', {
    work_order_id: w.id,
    step_no: await repo.nextStep(ctx, w.id),
    kind: step.kind,
    moved_on: step.date,
    note: step.note,
    scrapped: step.scrapped ?? '0',
    extra_cost: step.extraCost ?? '0',
    absorbed: step.absorbed ?? '0',
    ...madeBy(ctx),
  });
  const movements = [];
  for (const l of step.lines) {
    const lineId = await insertRow(ctx, 'production_move_lines', { move_id: id, item_id: l.itemId, godown_id: godownId, quantity: l.quantity, unit_cost: l.unitCost, byproduct: l.byproduct ?? false, ...madeBy(ctx) });
    const quantity = new Decimal(l.quantity).toFixed(4);
    movements.push(
      step.kind === 'issue'
        ? { itemId: l.itemId, godownId, direction: 'out' as const, kind: 'production_out' as const, quantity, sourceLineId: lineId }
        : { itemId: l.itemId, godownId, direction: 'in' as const, kind: 'production_in' as const, quantity, unitCost: l.unitCost, sourceLineId: lineId, ...(l.lots ? { lots: l.lots } : {}) },
    );
  }
  if (movements.length > 0) await inventory.recordMovements(ctx, SOURCE(id), { date: step.date, lines: movements });
  await auditModule(ctx, AUDIT_ACTIONS.PRODUCTION_MOVED, 'work_order', w.id, { code: w.code, step: step.kind, date: step.date, lines: step.lines.map((l) => l.quantity) });
  return id;
}
/** Materials leave stock at what stock says they cost that day; one stock has no cost for goes at its recipe or buying price. */
async function issue(ctx: ModuleCtx, w: repo.WorkOrderRecord, date: string, note: string | null, lines: Array<{ itemId: string; quantity: string }>): Promise<void> {
  const cost = new Map((await inventory.valuationAsOf(ctx, { asOf: date, itemIds: lines.map((l) => l.itemId) })).rows.map((r) => [r.itemId, r.unitCost]));
  const book = await costBook(ctx);
  const unitCost = (id: string): string => (Number(cost.get(id) ?? 0) > 0 ? cost.get(id)! : book.of(id).cost.toFixed(4));
  await record(ctx, w, { kind: 'issue', date, note, lines: lines.map((l) => ({ ...l, unitCost: unitCost(l.itemId) })) });
}

export async function moveMaterials(ctx: ModuleCtx, id: string, body: MaterialMoveBody): Promise<WorkOrderDetail> {
  const w = await openOrder(ctx, id);
  body.lines.forEach((l, i) => {
    if (body.lines.findIndex((x) => x.itemId === l.itemId) !== i) throw fieldError(`lines.${i}.itemId`, 'NOT_ALLOWED');
    if (l.itemId === w.itemId) throw fieldError(`lines.${i}.itemId`, 'NOT_ALLOWED');
  });
  if (body.kind === 'issue') await issue(ctx, w, body.date, body.note, body.lines);
  else {
    const used = new Map((await repo.listMaterials(ctx, id)).map((m) => [m.itemId, m]));
    const lines = body.lines.map((l, i) => {
      const m = used.get(l.itemId);
      if (!m || new Decimal(l.quantity).gt(m.used)) throw fieldError(`lines.${i}.quantity`, 'TOO_LARGE');
      return { ...l, unitCost: new Decimal(m.cost).div(m.used).toDecimalPlaces(4).toFixed(4) };
    });
    await record(ctx, w, { kind: 'return', date: body.date, note: body.note, lines });
  }
  await updateRow(ctx, 'work_orders', id, { status: 'in_progress', ...changedBy(ctx) });
  return getOrder(ctx, id);
}

/** The batch or serial numbers of the goods made. A batch nobody named takes the work order's own number. */
async function lotsMade(ctx: ModuleCtx, w: repo.WorkOrderRecord, body: FinishBody): Promise<LotPickView[]> {
  const [lots = []] = await inventory.cleanLots(ctx, [{ itemId: w.itemId, quantity: body.quantity, lots: body.lots }]);
  if (lots.length > 0 || !(await inventory.lotsEnabled(ctx))) return lots;
  const [item] = await masters.getStockItems(ctx.client, ctx.companyId, [w.itemId]);
  return item?.tracking === 'batch' && !item.tracksExpiry ? [{ code: w.code, expiryOn: null, quantity: body.quantity }] : [];
}

export async function finish(ctx: ModuleCtx, id: string, body: FinishBody): Promise<WorkOrderDetail> {
  const w = await openOrder(ctx, id);
  if (body.byproduct?.itemId === w.itemId) throw fieldError('byproduct.itemId', 'NOT_ALLOWED');
  const before = new Decimal(w.made).plus(w.scrapped);
  const processed = new Decimal(body.quantity).plus(body.scrapped);
  if (body.takeMaterials && processed.gt(0)) {
    const share = before.plus(processed).div(w.quantity);
    const lines = (await repo.listMaterials(ctx, id)).flatMap((m) => {
      const need = new Decimal(m.planned).times(share).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).minus(m.used);
      return need.gt(0) ? [{ itemId: m.itemId, quantity: need.toString() }] : [];
    });
    if (lines.length > 0) await issue(ctx, w, body.date, null, lines);
  }
  const used = plus((await repo.listMaterials(ctx, id)).map((m) => m.cost));
  const absorbed = plus((await repo.listMoves(ctx, id)).map((m) => m.absorbed));
  const materials = materialShare({ used, absorbed, left: new Decimal(w.quantity).minus(before), processed, last: body.last });
  const extra = (seesCost(ctx) ? body.extraCost : undefined) ?? extraCostFor({ makes: w.quantity, extraCost: w.extraCost }, processed);
  const b = body.byproduct;
  const unitCost = unitCostOf({ materials, extra, byproduct: b ? new Decimal(b.quantity).times(b.rate) : 0, good: body.quantity });
  await record(ctx, w, {
    kind: 'finish',
    date: body.date,
    note: body.note,
    scrapped: body.scrapped,
    extraCost: extra,
    absorbed: materials,
    lines: [...(Number(body.quantity) > 0 ? [{ itemId: w.itemId, quantity: body.quantity, unitCost, lots: await lotsMade(ctx, w, body) }] : []), ...(b ? [{ itemId: b.itemId, quantity: b.quantity, unitCost: b.rate, byproduct: true }] : [])],
  });
  await updateRow(ctx, 'work_orders', id, { status: body.last || before.plus(processed).gte(w.quantity) ? 'done' : 'in_progress', ...changedBy(ctx) });
  return getOrder(ctx, id);
}

/** Takes back the newest step; the stock it moved goes back too. */
export async function undoMove(ctx: ModuleCtx, moveId: string, body: ProductionUndoBody): Promise<WorkOrderDetail> {
  const move = found(await repo.findMove(ctx, moveId));
  await repo.lockOrder(ctx, move.workOrderId);
  const steps = await repo.listMoves(ctx, move.workOrderId);
  if (steps[0]?.id !== moveId) throw new AppError('PRODUCTION_UNDO_LATEST_ONLY');
  await inventory.voidMovements(ctx, SOURCE(moveId), body.reason);
  await updateRow(ctx, 'production_moves', moveId, { voided_at: new Date(), void_reason: body.reason, ...changedBy(ctx) });
  await updateRow(ctx, 'work_orders', move.workOrderId, { status: steps.length > 1 ? 'in_progress' : 'planned', ...changedBy(ctx) });
  await auditModule(ctx, AUDIT_ACTIONS.PRODUCTION_UNDONE, 'work_order', move.workOrderId, { step: move.kind, date: move.date, reason: body.reason });
  return getOrder(ctx, move.workOrderId);
}

export async function report(ctx: ModuleCtx, query: ProductionReportQuery): Promise<ProductionReport> {
  const sees = seesCost(ctx);
  return {
    made: (await repo.madeBetween(ctx, query)).map((r) => ({
      item: { id: r.itemId, name: r.itemName },
      unit: r.unit,
      quantity: r.quantity,
      scrapped: r.scrapped,
      cost: sees ? r.cost : null,
      perUnit: sees && Number(r.quantity) > 0 ? money(new Decimal(r.cost).div(r.quantity)) : null,
    })),
    materials: (await repo.usedBetween(ctx, query)).map((r) => ({ item: { id: r.itemId, name: r.itemName }, unit: r.unit, planned: r.planned, used: r.used, extra: r.extra, extraCost: sees ? r.extraCost : null })),
    inProgress: sees ? await repo.costInProgress(ctx) : null,
  };
}
