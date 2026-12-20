import type { CreateGodownBody, GodownDetail, GodownView, ListGodownsQuery, Paginated, UpdateGodownBody } from '@books/shared';

import * as godownRepo from './inventory.godowns.repository.js';
import type { InventoryCtx } from './inventory.types.js';
import { valuationAsOf } from './inventory.valuation.service.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import { recordOn } from '../audit/audit.service.js';
import * as settingsService from '../settings/settings.service.js';

/**
 * T-1203 D1: godown CRUD. Business rules live here; the routes decide permissions. Everything
 * runs in the caller's transaction through `ctx.client`. Deactivation is the only "delete"
 * (status, like masters); nothing is ever removed.
 */

/** A far-future date: "any date" for the has-stock check (a future-dated inflow still counts). */
const ALL_DATES = '9999-12-31';

const SORTS = new Set(['name', 'code']);

async function audit(ctx: InventoryCtx, action: string, id: string, summary: Record<string, unknown>): Promise<void> {
  await recordOn(
    ctx.client,
    { action, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: 'godown', entityId: id, summary },
    { userId: ctx.actor.userId, ip: ctx.actor.ip, requestId: ctx.actor.requestId },
  );
}

/** 23505 on the two unique indexes becomes the typed 409 with a field issue per column. */
async function uniqueGuarded<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err && typeof err === 'object' && (err as { code?: string }).code === '23505') {
      const constraint = (err as { constraint?: string }).constraint ?? '';
      const field = constraint.includes('code') ? 'code' : 'name';
      throw new AppError('INVENTORY_GODOWN_NAME_OR_CODE_TAKEN', undefined, {
        fieldIssues: { [field]: [{ code: 'ALREADY_EXISTS' }] },
        cause: err,
      });
    }
    throw err;
  }
}

async function requireGodown(ctx: InventoryCtx, id: string, forUpdate = false): Promise<GodownView> {
  const row = await godownRepo.findGodown(ctx.client, ctx.companyId, id, forUpdate);
  if (!row) throw new AppError('INVENTORY_GODOWN_NOT_FOUND');
  return row;
}

export async function listGodowns(ctx: InventoryCtx, query: ListGodownsQuery): Promise<Paginated<GodownView>> {
  const [field = 'name', dir = 'asc'] = (query.sort ?? 'name:asc').split(':');
  if (!SORTS.has(field)) {
    throw new AppError('REQUEST_SORT_FIELD_INVALID', { field: query.sort ?? '', allowed: [...SORTS].join(', ') }, { fieldIssues: { sort: [{ code: 'OPTION_INVALID' }] } });
  }
  const { rows, total } = await godownRepo.listGodowns(ctx.client, {
    companyId: ctx.companyId,
    status: query.status,
    ...(query.search !== undefined ? { search: query.search } : {}),
    page: query.page,
    pageSize: query.pageSize,
    sortColumn: field as 'name' | 'code',
    sortDir: dir === 'desc' ? 'desc' : 'asc',
  });
  return { data: rows, page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) };
}

/** `valuesVisible` is the controller's decision (T-1201 D14); the service only honours it. */
export async function getGodown(ctx: InventoryCtx, id: string, valuesVisible: boolean): Promise<GodownDetail> {
  const godown = await requireGodown(ctx, id);
  const { date: asOf } = await accountingService.resolveReadDate(ctx, undefined);
  const held = await godownRepo.pageStockByGodown(ctx.client, {
    companyId: ctx.companyId,
    asOf,
    godownId: id,
    itemId: null,
    includeOpening: true,
    limit: 1,
    offset: 0,
  });
  let totalValue: string | null = null;
  if (valuesVisible) totalValue = (await valuationAsOf(ctx, { asOf, godownId: id })).totalValue;
  return { ...godown, itemCount: held.total, valuesVisible, totalValue };
}

export async function createGodown(ctx: InventoryCtx, body: CreateGodownBody): Promise<GodownView> {
  if (!(await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'inventory'))) throw new AppError('INVENTORY_DISABLED');
  // The default godown always exists, so every godown made here is a second (or later) one.
  if (!(await settingsService.isFeatureEnabled(ctx.client, ctx.companyId, 'multi_godown'))) throw new AppError('INVENTORY_MULTI_GODOWN_DISABLED');
  const row = await uniqueGuarded(() =>
    godownRepo.insertGodown(ctx.client, ctx.companyId, { name: body.name, code: body.code ?? null, address: body.address ? body.address : null }, ctx.actor.userId),
  );
  await audit(ctx, AUDIT_ACTIONS.INVENTORY_GODOWN_CREATED, row.id, { name: row.name, code: row.code });
  return row;
}

export async function updateGodown(ctx: InventoryCtx, id: string, body: UpdateGodownBody): Promise<GodownView> {
  const before = await requireGodown(ctx, id, true);
  const patch: { name?: string; code?: string | null; address?: string | null } = {};
  if (body.name !== undefined) patch.name = body.name;
  if (body.code !== undefined) patch.code = body.code;
  if (body.address !== undefined) patch.address = body.address === null || body.address === '' ? null : body.address;
  const row = await uniqueGuarded(() => godownRepo.updateGodown(ctx.client, ctx.companyId, id, patch, ctx.actor.userId));
  await audit(ctx, AUDIT_ACTIONS.INVENTORY_GODOWN_UPDATED, id, {
    name: row.name,
    code: row.code,
    changed: Object.keys(patch),
    previousName: before.name,
    previousCode: before.code,
  });
  return row;
}

export async function setGodownStatus(ctx: InventoryCtx, id: string, status: 'active' | 'inactive'): Promise<GodownView> {
  const before = await requireGodown(ctx, id, true);
  if (before.status === status) return before;
  if (status === 'inactive') {
    if (before.isDefault) throw new AppError('INVENTORY_GODOWN_DEFAULT_LOCKED');
    // D1: non-zero today (company date) blocks; the all-dates check also catches a future-dated inflow.
    const { date: today } = await accountingService.resolveReadDate(ctx, undefined);
    for (const asOf of [today, ALL_DATES]) {
      const held = await godownRepo.pageStockByGodown(ctx.client, {
        companyId: ctx.companyId,
        asOf,
        godownId: id,
        itemId: null,
        includeOpening: true,
        limit: 1,
        offset: 0,
      });
      if (held.total > 0) throw new AppError('INVENTORY_GODOWN_HAS_STOCK');
    }
  }
  const row = await godownRepo.setGodownStatus(ctx.client, ctx.companyId, id, status, ctx.actor.userId);
  await audit(ctx, AUDIT_ACTIONS.INVENTORY_GODOWN_STATUS_CHANGED, id, { name: row.name, from: before.status, to: status });
  return row;
}

/** Moves the default flag atomically; the item masters' virtual opening stock follows it (T-1201 D7). */
export async function makeDefault(ctx: InventoryCtx, id: string): Promise<GodownView> {
  const target = await requireGodown(ctx, id, true);
  if (target.status !== 'active') throw new AppError('INVENTORY_GODOWN_INACTIVE', { godown: target.name });
  if (target.isDefault) return target;
  const row = await godownRepo.moveDefaultGodown(ctx.client, ctx.companyId, id, ctx.actor.userId);
  await audit(ctx, AUDIT_ACTIONS.INVENTORY_GODOWN_DEFAULT_CHANGED, id, { name: row.name });
  return row;
}
