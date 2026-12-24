import {
  addMonths,
  feePeriodIn,
  type FirmFeeListQuery,
  type FirmFeeListResponse,
  type FirmFeeOptionsResponse,
  type FirmFeeRow,
  type SaveFirmFeeSettingsBody,
  type SetFirmFeesBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';

import * as repo from './firm-fees.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import { todayIst } from '../gst/gst.rules.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import { asPlatform } from '../subscriptions/subscriptions.scope.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-5802 - what the firm charges each client, and which month is billed. Fees are the firm owner's business: every
 * function here needs the firm's settings rights and reach over every client, so staff and managers never see an amount.
 */
export interface FirmFeesCtx {
  client: PoolClient;
  userId: string;
  firmId: string;
  canEdit: boolean;
  ip?: string;
  requestId?: string;
}

/** Who may see and change a firm's fees. Fail-closed: both the right and firm-wide reach. */
export async function feeRights(client: PoolClient, userId: string, firmId: string): Promise<{ view: boolean; edit: boolean }> {
  const keys = await rbacService.getEffectivePermissions(userId, 'ca_firm', firmId);
  const wide = await tenancyService.hasFirmWideReach(client, userId, firmId);
  return { view: wide && keys.includes('settings.view'), edit: wide && keys.includes('settings.edit') };
}

export async function buildCtx(input: { client: PoolClient; userId: string; tenancy: TenancyContext; ip?: string; requestId?: string }): Promise<FirmFeesCtx> {
  const { client, userId, tenancy, ip, requestId } = input;
  if (tenancy.scopeType !== 'ca_firm' || !tenancy.caFirmId) throw new AppError('TENANCY_SCOPE_REQUIRED');
  const rights = await feeRights(client, userId, tenancy.caFirmId);
  if (!rights.view) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'settings.view' });
  return { client, userId, firmId: tenancy.caFirmId, canEdit: rights.edit, ...(ip !== undefined ? { ip } : {}), ...(requestId !== undefined ? { requestId } : {}) };
}

function requireEdit(ctx: FirmFeesCtx): void {
  if (!ctx.canEdit) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'settings.edit' });
}

export const currentMonth = (): string => todayIst().slice(0, 7);
/** How far back a month nobody billed is still pointed out. */
const LOOK_BACK_MONTHS = 12;

// ------------------------------------------------------------------- one month

export interface MonthRow extends FirmFeeRow {
  missedMonths: string[];
}

/** Every client of the firm except its own company, with where it stands in `month`. Call with platform reach. */
export async function monthRows(client: PoolClient, firmId: string, houseId: string | null, month: string): Promise<MonthRow[]> {
  const oldest = addMonths(month, -LOOK_BACK_MONTHS);
  const clients = (await repo.listClients(client, firmId)).filter((c) => c.companyId !== houseId);
  const billsOf = new Map<string, repo.BillRow[]>();
  for (const b of await repo.listBills(client, firmId, `${oldest}-01`)) billsOf.set(b.clientId, [...(billsOf.get(b.clientId) ?? []), b]);

  return clients.map((c) => {
    const bills = billsOf.get(c.companyId) ?? [];
    const fee =
      c.amount === null || c.frequency === null || c.startMonth === null || c.version === null
        ? null
        : { amount: c.amount, frequency: c.frequency, startMonth: c.startMonth, endMonth: c.endMonth, description: c.description, version: c.version };
    const period = fee && feePeriodIn(fee, month);
    const covering = (p: { from: string; to: string }) => bills.find((b) => b.from <= p.to && b.to >= p.from);
    // With nothing due, only an invoice that starts in this month belongs to it, so a yearly invoice shows once.
    const bill = period ? covering(period) : bills.find((b) => b.from.startsWith(month));
    const missedMonths = fee
      ? Array.from({ length: LOOK_BACK_MONTHS }, (_, i) => addMonths(oldest, i)).filter((m) => {
          const p = feePeriodIn(fee, m);
          return p !== null && !covering(p);
        })
      : [];
    return {
      company: { id: c.companyId, name: c.name },
      fee,
      state: bill ? 'billed' : period ? 'to_bill' : fee ? 'not_due' : 'no_fee',
      period: bill ? { from: bill.from, to: bill.to } : period,
      invoice: bill ? { id: bill.companyId === houseId ? bill.documentId : null, number: bill.number, status: bill.status, total: bill.total } : null,
      missedMonths,
    };
  });
}

export async function list(ctx: FirmFeesCtx, q: FirmFeeListQuery): Promise<FirmFeeListResponse> {
  const now = currentMonth();
  const { settings, all } = await asPlatform(ctx.client, async () => {
    const found = await repo.findSettings(ctx.client, ctx.firmId);
    return { settings: found, all: await monthRows(ctx.client, ctx.firmId, found?.companyId ?? null, q.month) };
  });

  const inState = (state: FirmFeeRow['state']) => all.filter((r) => r.state === state);
  const toBill = inState('to_bill');
  const billed = inState('billed');
  const sum = (amounts: string[]): string => amounts.reduce((total, a) => total.plus(a), new Decimal(0)).toFixed(2);
  const firstMissed = all.flatMap((r) => r.missedMonths.filter((m) => m < now)).sort()[0];
  const needle = q.search?.toLowerCase();
  const rows = all.filter((r) => (!q.state || r.state === q.state) && (!needle || r.company.name.toLowerCase().includes(needle)));
  const start = (q.page - 1) * q.pageSize;
  return {
    data: rows.slice(start, start + q.pageSize).map(({ missedMonths: _, ...row }) => row),
    page: q.page,
    pageSize: q.pageSize,
    total: rows.length,
    totalPages: Math.max(1, Math.ceil(rows.length / q.pageSize)),
    month: q.month,
    currentMonth: now,
    settings: settings && {
      company: { id: settings.companyId, name: settings.companyName },
      item: { id: settings.itemId, name: settings.itemName },
      usable: settings.usable,
      version: settings.version,
    },
    can: { edit: ctx.canEdit },
    summary: {
      toBill: { count: toBill.length, amount: sum(toBill.map((r) => r.fee!.amount)) },
      billed: { count: billed.length, amount: sum(billed.map((r) => r.invoice!.total)) },
      notDue: inState('not_due').length,
      noFee: inState('no_fee').length,
    },
    toBillIds: toBill.map((r) => r.company.id),
    missed: firstMissed ? { month: firstMissed, count: all.filter((r) => r.missedMonths.includes(firstMissed)).length } : null,
  };
}

// ------------------------------------------------------------------- setting up

/** The firm's own log. Managers can read it, so it says whose fee changed and never the amount. */
async function audit(ctx: FirmFeesCtx, action: string, entityId: string, summary: Record<string, unknown>): Promise<void> {
  await recordOn(
    ctx.client,
    { action, scopeType: 'ca_firm', scopeId: ctx.firmId, entityType: 'firm_client_fee', entityId, summary },
    { userId: ctx.userId, ...(ctx.ip !== undefined ? { ip: ctx.ip } : {}), ...(ctx.requestId !== undefined ? { requestId: ctx.requestId } : {}) },
  );
}

/** The same fee for every client named, or for none of them. */
export async function setFees(ctx: FirmFeesCtx, body: SetFirmFeesBody): Promise<void> {
  requireEdit(ctx);
  const { clients, settings } = await asPlatform(ctx.client, async () => ({
    clients: new Map((await repo.listClients(ctx.client, ctx.firmId)).map((c) => [c.companyId, c])),
    settings: await repo.findSettings(ctx.client, ctx.firmId),
  }));
  const values = { amount: body.amount, frequency: body.frequency, startMonth: body.startMonth, endMonth: body.endMonth, description: body.description || null };
  for (const { companyId, version } of body.clients) {
    const client = clients.get(companyId);
    if (!client || companyId === settings?.companyId) throw new AppError('FIRM_FEE_CLIENT_INVALID');
    if (!(await repo.saveFee(ctx.client, ctx.firmId, companyId, version, values, ctx.userId))) throw new AppError('FIRM_FEE_VERSION_CONFLICT');
    await audit(ctx, AUDIT_ACTIONS.FIRM_FEE_SET, companyId, { client: client.name, frequency: values.frequency, startMonth: values.startMonth, endMonth: values.endMonth });
  }
}

export async function removeFee(ctx: FirmFeesCtx, companyId: string, version: number): Promise<void> {
  requireEdit(ctx);
  const client = (await asPlatform(ctx.client, () => repo.listClients(ctx.client, ctx.firmId))).find((c) => c.companyId === companyId);
  if (!(await repo.removeFee(ctx.client, ctx.firmId, companyId, version, ctx.userId))) throw new AppError('FIRM_FEE_VERSION_CONFLICT');
  await audit(ctx, AUDIT_ACTIONS.FIRM_FEE_REMOVED, companyId, { client: client?.name ?? null });
}

const SERVICES_OFFERED = 200;

export async function options(ctx: FirmFeesCtx, companyId: string | undefined): Promise<FirmFeeOptionsResponse> {
  requireEdit(ctx);
  return asPlatform(ctx.client, async () => {
    const companies = (await repo.listClients(ctx.client, ctx.firmId)).map((c) => ({ id: c.companyId, name: c.name }));
    if (companyId === undefined) return { companies, services: [] };
    if (!companies.some((c) => c.id === companyId)) throw new AppError('FIRM_FEE_CLIENT_INVALID');
    const items = await mastersService.listItems(ctx.client, companyId, { status: 'active', itemType: 'service', page: 1, pageSize: SERVICES_OFFERED });
    return { companies, services: items.data.map((i) => ({ id: i.id, name: i.name })) };
  });
}

export async function saveSettings(ctx: FirmFeesCtx, body: SaveFirmFeeSettingsBody): Promise<void> {
  requireEdit(ctx);
  const company = await asPlatform(ctx.client, async () => {
    const found = (await repo.listClients(ctx.client, ctx.firmId)).find((c) => c.companyId === body.companyId);
    if (!found) throw new AppError('FIRM_FEE_CLIENT_INVALID');
    const [item] = await mastersService.getItemsByIds(ctx.client, body.companyId, [body.itemId]);
    if (!item || item.itemType !== 'service' || item.status !== 'active') throw new AppError('FIRM_FEE_SERVICE_INVALID');
    return found;
  });
  if (!(await repo.saveSettings(ctx.client, ctx.firmId, { ...body, userId: ctx.userId }))) throw new AppError('FIRM_FEE_VERSION_CONFLICT');
  await audit(ctx, AUDIT_ACTIONS.FIRM_FEE_SETTINGS_SAVED, ctx.firmId, { company: company.name });
}
