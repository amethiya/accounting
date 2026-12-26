import {
  packingNeeded,
  type PackingSetup,
  type PackingSetupBody,
  type PackingUsage,
  type PackingUsageQuery,
  type Paginated,
  type RecordListQuery,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { quantityOnHand } from './inventory.ledger.js';
import type { InventoryCtx } from './inventory.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as settingsService from '../settings/settings.service.js';

/**
 * Packing material (T-6605): what each item is packed in. When the goods of a challan or an invoice leave stock, their
 * packing leaves with them, as movements of the same document, so voiding the document brings both back.
 */

interface RuleRow {
  itemId: string;
  materialItemId: string;
  quantity: string;
  perQuantity: string;
  roundUp: boolean;
}

async function rulesOf(ctx: InventoryCtx, itemIds: string[]): Promise<RuleRow[]> {
  if (itemIds.length === 0) return [];
  const { rows } = await ctx.client.query<RuleRow>(
    `SELECT item_id AS "itemId", material_item_id AS "materialItemId", trim_scale(quantity)::text AS quantity,
            trim_scale(per_quantity)::text AS "perQuantity", round_up AS "roundUp"
       FROM item_packing_materials
      WHERE company_id = $1 AND item_id = ANY($2::uuid[])
      ORDER BY item_id, line_no`,
    [ctx.companyId, itemIds],
  );
  return rows;
}

/** The packing that goes out with these goods. One movement per material and store. */
export async function packingLinesFor(
  ctx: InventoryCtx,
  goods: ReadonlyArray<{ itemId: string; godownId: string; quantity: string }>,
): Promise<Array<{ itemId: string; godownId: string; direction: 'out'; kind: 'packing_out'; quantity: string }>> {
  if (goods.length === 0 || !(await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'packing_material'))) return [];
  const rules = await rulesOf(ctx, [...new Set(goods.map((g) => g.itemId))]);
  if (rules.length === 0) return [];
  const active = new Set((await mastersService.getStockItems(ctx.client, ctx.companyId, rules.map((r) => r.materialItemId))).filter((i) => i.status === 'active' && i.itemType === 'goods').map((i) => i.id));

  // The same goods on two lines are packed together, so a part-filled box is counted once.
  const sent = new Map<string, { itemId: string; godownId: string; quantity: Decimal }>();
  for (const g of goods) {
    const key = `${g.itemId}|${g.godownId}`;
    sent.set(key, { itemId: g.itemId, godownId: g.godownId, quantity: (sent.get(key)?.quantity ?? new Decimal(0)).plus(g.quantity) });
  }
  const out = new Map<string, { itemId: string; godownId: string; quantity: Decimal }>();
  for (const s of sent.values()) {
    for (const r of rules) {
      if (r.itemId !== s.itemId || !active.has(r.materialItemId)) continue;
      const key = `${r.materialItemId}|${s.godownId}`;
      out.set(key, { itemId: r.materialItemId, godownId: s.godownId, quantity: (out.get(key)?.quantity ?? new Decimal(0)).plus(packingNeeded(r, s.quantity)) });
    }
  }
  return [...out.values()].filter((l) => l.quantity.gt(0)).map((l) => ({ itemId: l.itemId, godownId: l.godownId, direction: 'out', kind: 'packing_out', quantity: l.quantity.toFixed(4) }));
}

// ------------------------------------------------------------------ setup

const itemView = (i: mastersService.StockItem) => ({ id: i.id, name: i.name, code: i.code, unit: i.unit });

async function setupsOf(ctx: InventoryCtx, itemIds: string[]): Promise<PackingSetup[]> {
  const rules = await rulesOf(ctx, itemIds);
  const items = new Map((await mastersService.getStockItems(ctx.client, ctx.companyId, [...itemIds, ...rules.map((r) => r.materialItemId)])).map((i) => [i.id, i]));
  return itemIds.flatMap((id) => {
    const item = items.get(id);
    if (!item) return [];
    return [
      {
        item: itemView(item),
        materials: rules
          .filter((r) => r.itemId === id)
          .map((r) => ({ material: itemView(items.get(r.materialItemId)!), quantity: r.quantity, perQuantity: r.perQuantity, roundUp: r.roundUp })),
      },
    ];
  });
}

/** Items that have packing set up, by name. */
export async function listSetups(ctx: InventoryCtx, query: RecordListQuery): Promise<Paginated<PackingSetup>> {
  const { rows } = await ctx.client.query<{ id: string }>(`SELECT DISTINCT item_id AS id FROM item_packing_materials WHERE company_id = $1`, [ctx.companyId]);
  const withRules = new Set(rows.map((r) => r.id));
  const ids = (await mastersService.listGoodsForStock(ctx.client, ctx.companyId, query.search)).filter((i) => withRules.has(i.id)).map((i) => i.id);
  const start = (query.page - 1) * query.pageSize;
  return {
    data: await setupsOf(ctx, ids.slice(start, start + query.pageSize)),
    page: query.page,
    pageSize: query.pageSize,
    total: ids.length,
    totalPages: Math.max(1, Math.ceil(ids.length / query.pageSize)),
  };
}

export async function getSetup(ctx: InventoryCtx, itemId: string): Promise<PackingSetup> {
  const [setup] = await setupsOf(ctx, [itemId]);
  if (!setup) throw new AppError('MASTERS_ITEM_NOT_FOUND');
  return setup;
}

export async function saveSetup(ctx: InventoryCtx, itemId: string, body: PackingSetupBody): Promise<PackingSetup> {
  const items = new Map((await mastersService.getStockItems(ctx.client, ctx.companyId, [itemId, ...body.materials.map((m) => m.materialItemId)])).map((i) => [i.id, i]));
  const item = items.get(itemId);
  if (!item) throw new AppError('MASTERS_ITEM_NOT_FOUND');
  if (item.itemType !== 'goods') throw new AppError('INVENTORY_ITEM_NOT_STOCKABLE', { item: item.name });
  for (const m of body.materials) {
    const material = items.get(m.materialItemId);
    if (!material) throw new AppError('MASTERS_ITEM_NOT_FOUND');
    if (material.id === itemId || material.itemType !== 'goods' || material.status !== 'active') throw new AppError('INVENTORY_PACKING_ITEM_INVALID', { item: material.name });
  }
  await ctx.client.query(`DELETE FROM item_packing_materials WHERE company_id = $1 AND item_id = $2`, [ctx.companyId, itemId]);
  if (body.materials.length > 0) {
    await ctx.client.query(
      `INSERT INTO item_packing_materials (company_id, item_id, line_no, material_item_id, quantity, per_quantity, round_up, created_by)
       SELECT $1, $2, t.ord, t.material, t.quantity, t.per, t.round_up, $7
         FROM unnest($3::uuid[], $4::numeric[], $5::numeric[], $6::boolean[]) WITH ORDINALITY AS t(material, quantity, per, round_up, ord)`,
      [ctx.companyId, itemId, body.materials.map((m) => m.materialItemId), body.materials.map((m) => m.quantity), body.materials.map((m) => m.perQuantity), body.materials.map((m) => m.roundUp), ctx.actor.userId],
    );
  }
  await recordOn(
    ctx.client,
    {
      action: AUDIT_ACTIONS.INVENTORY_PACKING_SETUP_CHANGED,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'item',
      entityId: itemId,
      summary: { name: item.name, materials: body.materials.map((m) => items.get(m.materialItemId)!.name).join(', ') },
    },
    ctx.actor,
  );
  return getSetup(ctx, itemId);
}

// ------------------------------------------------------------------ usage

/** How much of each packing material went out with goods between two days, and what is left now. */
export async function usage(ctx: InventoryCtx, query: PackingUsageQuery): Promise<PackingUsage> {
  const { rows } = await ctx.client.query<{ id: string; used: string }>(
    `SELECT x.id, COALESCE(sum(m.quantity), 0)::numeric(18,4)::text AS used
       FROM (SELECT DISTINCT material_item_id AS id FROM item_packing_materials WHERE company_id = $1
             UNION SELECT item_id FROM stock_movements WHERE company_id = $1 AND kind = 'packing_out' AND voided_at IS NULL AND movement_date BETWEEN $2 AND $3) x
       LEFT JOIN stock_movements m ON m.company_id = $1 AND m.item_id = x.id AND m.kind = 'packing_out' AND m.voided_at IS NULL AND m.movement_date BETWEEN $2 AND $3
      GROUP BY x.id`,
    [ctx.companyId, query.from, query.to],
  );
  const used = new Map(rows.map((r) => [r.id, r.used]));
  const ids = [...used.keys()];
  const items = await mastersService.getStockItems(ctx.client, ctx.companyId, ids);
  const onHand = new Map((ids.length > 0 ? await quantityOnHand(ctx, { asOf: '9999-12-31', itemIds: ids }) : []).map((r) => [r.itemId, r.quantity]));
  return {
    rows: items
      .map((i) => {
        const left = onHand.get(i.id) ?? '0.0000';
        return { material: itemView(i), used: used.get(i.id)!, onHand: left, reorderLevel: i.reorderLevel, low: new Decimal(i.reorderLevel).gt(0) && new Decimal(left).lte(i.reorderLevel) };
      })
      .sort((a, b) => a.material.name.localeCompare(b.material.name, 'en', { sensitivity: 'base' })),
  };
}
