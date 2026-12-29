import {
  isPeriodAllowed,
  resolveUqc,
  type GstRateClassificationRow,
  type GstSettingsView,
  type GstUnitMappingRow,
  type SetRateClassificationsBody,
  type SetUnitMappingsBody,
  type UpdateGstSettingsBody,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { gstCompanyNotRegistered, gstPeriodInvalid, gstRateNotZero, gstTaxRateNotFound, gstUqcUnknown } from './gst.errors.js';
import * as rulesRepo from './gst.rules.repository.js';
import { todayIst } from './gst.rules.service.js';
import * as repo from './gst.settings.repository.js';
import type { GstCtx, SettingsRow } from './gst.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * T-1901: company GST settings, 0 % rate classification and unit -> UQC mapping. Tax rates and items are read through
 * the masters SERVICE only (never its repository). Audit goes through `recordOn`, inside the request transaction.
 */

const toView = (s: SettingsRow): GstSettingsView => ({ ...s });

async function audit(ctx: GstCtx, action: string, entityType: string, entityId: string, summary: Record<string, unknown>): Promise<void> {
  await recordOn(
    ctx.client,
    { action, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType, entityId, summary },
    ctx.actor,
  );
}

// ---------------------------------------------------------------- guards for T-1902+

/** D7: a GSTIN and a state code must be on the company before any return is prepared (Q-GST-08 A, Q-SAL-01 A). */
export async function assertGstRegistered(ctx: Pick<GstCtx, 'client' | 'companyId'>): Promise<{ gstin: string; stateCode: string; name: string }> {
  const profile = await tenancyService.getCompanyTaxProfile(ctx.client, ctx.companyId);
  if (!profile.gstin || !profile.stateCode) throw gstCompanyNotRegistered();
  return { gstin: profile.gstin, stateCode: profile.stateCode, name: profile.name };
}

/** D6: a period must start no earlier than July 2017 and end no later than the current month (IST). */
export function assertValidPeriod(period: string): void {
  if (!isPeriodAllowed(period, todayIst())) throw gstPeriodInvalid();
}

// --------------------------------------------------------------------- settings

async function loadSettings(ctx: Pick<GstCtx, 'client' | 'companyId'>, forUpdate = false): Promise<SettingsRow> {
  await repo.insertSettingsIfAbsent(ctx.client, ctx.companyId); // lazy defaults, like company_settings
  const row = await repo.findSettings(ctx.client, ctx.companyId, forUpdate);
  if (!row) throw new Error('gst_company_settings row missing after insert.');
  return row;
}

export async function getSettings(ctx: GstCtx): Promise<GstSettingsView> {
  return toView(await loadSettings(ctx));
}

/** The settings as the return logic reads them (T-1902+). */
export async function readSettings(ctx: Pick<GstCtx, 'client' | 'companyId'>): Promise<GstSettingsView> {
  return toView(await loadSettings(ctx));
}

export async function updateSettings(ctx: GstCtx, body: UpdateGstSettingsBody): Promise<GstSettingsView> {
  const current = await loadSettings(ctx, true);
  if (current.version !== body.expectedVersion) throw new AppError('GST_SETTINGS_VERSION_CONFLICT');
  const next = {
    returnFrequency: body.returnFrequency ?? current.returnFrequency,
    itcBasis: body.itcBasis ?? current.itcBasis,
    aatoBand: body.aatoBand ?? current.aatoBand,
  };
  const changed: Record<string, { from: string; to: string }> = {};
  if (next.returnFrequency !== current.returnFrequency) changed.returnFrequency = { from: current.returnFrequency, to: next.returnFrequency };
  if (next.itcBasis !== current.itcBasis) changed.itcBasis = { from: current.itcBasis, to: next.itcBasis };
  if (next.aatoBand !== current.aatoBand) changed.aatoBand = { from: current.aatoBand, to: next.aatoBand };
  if (Object.keys(changed).length === 0) return toView(current);
  await repo.updateSettings(ctx.client, ctx.companyId, ctx.actor.userId, next);
  const updated = await loadSettings(ctx);
  await audit(ctx, AUDIT_ACTIONS.GST_SETTINGS_UPDATED, 'gst_settings', ctx.companyId, { changed, version: updated.version });
  return toView(updated);
}

// ------------------------------------------------------- rate classifications

const isZeroRate = (r: { rate: string; cessRate: string }): boolean => new Decimal(r.rate).isZero() && new Decimal(r.cessRate).isZero();

async function activeZeroRates(ctx: GstCtx): Promise<{ id: string; name: string; rate: string }[]> {
  const out: { id: string; name: string; rate: string }[] = [];
  for (let page = 1; ; page += 1) {
    const res = await mastersService.listTaxRates(ctx.client, ctx.companyId, { page, pageSize: 200, status: 'active' });
    for (const r of res.data) if (isZeroRate(r)) out.push({ id: r.id, name: r.name, rate: r.rate });
    if (page * 200 >= res.total) break;
  }
  return out;
}

export async function listRateClassifications(ctx: GstCtx): Promise<{ items: GstRateClassificationRow[] }> {
  const [rates, stored] = await Promise.all([activeZeroRates(ctx), repo.listClassifications(ctx.client, ctx.companyId)]);
  const byRate = new Map(stored.map((s) => [s.taxRateId, s.category as GstRateClassificationRow['effectiveCategory']]));
  return {
    items: rates.map((r) => {
      const category = byRate.get(r.id) ?? null;
      return { taxRateId: r.id, name: r.name, rate: r.rate, category, effectiveCategory: category ?? 'nil_rated' };
    }),
  };
}

export async function setRateClassifications(ctx: GstCtx, body: SetRateClassificationsBody): Promise<{ items: GstRateClassificationRow[] }> {
  const wanted = new Map(body.items.map((i) => [i.taxRateId, i.category])); // last one wins
  // Validate everything first so a bad row writes nothing.
  const rates = new Map<string, { name: string }>();
  for (const id of wanted.keys()) {
    let taxRate;
    try {
      taxRate = await mastersService.getTaxRate(ctx.client, ctx.companyId, id);
    } catch (err) {
      if (err instanceof AppError && err.reason === 'MASTERS_TAX_RATE_NOT_FOUND') throw gstTaxRateNotFound();
      throw err;
    }
    if (!isZeroRate(taxRate)) throw gstRateNotZero(id);
    rates.set(id, { name: taxRate.name });
  }
  for (const [id, category] of wanted) {
    if (category === null) await repo.deleteClassification(ctx.client, ctx.companyId, id);
    else await repo.upsertClassification(ctx.client, ctx.companyId, id, category, ctx.actor.userId);
    await audit(ctx, AUDIT_ACTIONS.GST_RATE_CLASSIFICATION_SET, 'gst_rate_classification', id, { rate: rates.get(id)!.name, category });
  }
  return listRateClassifications(ctx);
}

// ------------------------------------------------------------------ unit mappings

async function knownCodes(ctx: GstCtx): Promise<Set<string>> {
  return new Set((await rulesRepo.listUqcCodes(ctx.client)).map((c) => c.code));
}

/** T-6706: how any unit is written for the government, by the company's own mappings first. */
export async function uqcReader(ctx: Pick<GstCtx, 'client' | 'companyId'>): Promise<(unit: string) => string> {
  const [stored, codes] = await Promise.all([repo.listUnitMappings(ctx.client, ctx.companyId), rulesRepo.listUqcCodes(ctx.client)]);
  const mappings = new Map(stored.map((m) => [m.unit, m.uqc]));
  const known = new Set(codes.map((c) => c.code));
  return (unit) => resolveUqc(unit, mappings, known).uqc;
}

export async function listUnitMappings(ctx: GstCtx): Promise<{ items: GstUnitMappingRow[] }> {
  const [goods, stored, codes] = await Promise.all([
    mastersService.listGoodsForStock(ctx.client, ctx.companyId),
    repo.listUnitMappings(ctx.client, ctx.companyId),
    knownCodes(ctx),
  ]);
  const counts = new Map<string, number>();
  for (const g of goods) {
    const unit = g.unit.trim().toUpperCase();
    counts.set(unit, (counts.get(unit) ?? 0) + 1);
  }
  const mappings = new Map(stored.map((m) => [m.unit, m.uqc]));
  for (const unit of mappings.keys()) if (!counts.has(unit)) counts.set(unit, 0);
  const none = new Map<string, string>();
  const items = [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([unit, itemCount]): GstUnitMappingRow => {
      const suggested = resolveUqc(unit, none, codes);
      const effective = resolveUqc(unit, mappings, codes);
      return { unit, itemCount, uqc: mappings.get(unit) ?? null, suggestedUqc: suggested.uqc, effectiveUqc: effective.uqc, source: effective.source };
    });
  return { items };
}

export async function setUnitMappings(ctx: GstCtx, body: SetUnitMappingsBody): Promise<{ items: GstUnitMappingRow[] }> {
  const codes = await knownCodes(ctx);
  const wanted = new Map(body.items.map((i) => [i.unit, i.uqc]));
  for (const uqc of wanted.values()) if (uqc !== null && !codes.has(uqc)) throw gstUqcUnknown(uqc);
  for (const [unit, uqc] of wanted) {
    if (uqc === null) await repo.deleteUnitMapping(ctx.client, ctx.companyId, unit);
    else await repo.upsertUnitMapping(ctx.client, ctx.companyId, unit, uqc, ctx.actor.userId);
    await audit(ctx, AUDIT_ACTIONS.GST_UNIT_MAPPING_SET, 'gst_unit_mapping', ctx.companyId, { unit, uqc });
  }
  return listUnitMappings(ctx);
}
