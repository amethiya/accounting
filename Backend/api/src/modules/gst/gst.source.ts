import { periodRange, type GstRuleKey, type GstSettingsView, type GstSupplyCategory } from '@books/shared';

import type { Gstr1Input, OutwardDocument } from './gst.gstr1.compute.js';
import * as rulesRepo from './gst.rules.repository.js';
import * as settingsRepo from './gst.settings.repository.js';
import * as settingsService from './gst.settings.service.js';
import type { GstCtx, RuleRow } from './gst.types.js';
import * as gstAdvances from '../gst-advances/gst-advances.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as shopGst from '../online-sales/online-sales.gst.service.js';
import * as salesGst from '../sales/sales.gst.service.js';

/**
 * T-1902 D1/D9 - gathers everything one GSTR-1 computation needs: approved outward documents (through the sales
 * SERVICE), the effective-dated rules, the company's 0 % classifications and unit mappings, and HSN descriptions
 * (through the masters SERVICE). Read-only. Every query is company-scoped by the callee.
 */

export function ruleResolver(all: RuleRow[]): Gstr1Input['ruleAsOf'] {
  const byKey = new Map<string, RuleRow[]>();
  for (const r of all) {
    const list = byKey.get(r.key) ?? [];
    list.push(r);
    byKey.set(r.key, list); // newest first (the repository orders effective_from DESC)
  }
  return (key: GstRuleKey, asOf: string): string => {
    const hit = byKey.get(key)?.find((r) => r.effectiveFrom <= asOf);
    if (!hit) throw new Error(`GST rule ${key} has no value in force on ${asOf}.`);
    return hit.value;
  };
}

async function hsnDescriptions(ctx: GstCtx): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let page = 1; ; page += 1) {
    const res = await mastersService.listHsnCodes(ctx.client, ctx.companyId, { page, pageSize: 200, status: 'all' });
    for (const h of res.data) out.set(h.code, h.description);
    if (page * 200 >= res.total) break;
  }
  return out;
}

/** What was sold in a period: the app's own invoices and credit notes, and those online shops issued for the company. */
export async function listOutward(ctx: Pick<GstCtx, 'client' | 'companyId'>, range: { from: string; to: string }): Promise<OutwardDocument[]> {
  const db = { client: ctx.client, companyId: ctx.companyId };
  const [own, shops] = await Promise.all([salesGst.listOutwardDocuments(db, range), shopGst.listOutwardDocuments(db, range)]);
  return [...own, ...shops];
}

export interface GstSource {
  input: Gstr1Input;
  settings: GstSettingsView;
  unposted: number;
  /** T-6704: receipts of the period no invoice accounts for, and advances whose invoice still carries the full tax. */
  advanceIssues: { unreported: { id: string; label: string; date: string; party: string }[]; toUse: { id: string; label: string; date: string; party: string }[] };
  /** Stored 0 % classifications are in `input.classifications`; names of the company's 0 % rates for readiness samples. */
  zeroRateNames: Map<string, string>;
}

export async function loadGstSource(ctx: GstCtx, period: string): Promise<GstSource> {
  const range = periodRange(period);
  const salesCtx = { client: ctx.client, companyId: ctx.companyId };
  const [documents, advances, unposted, allRules, stored, mappings, uqc, descriptions, settings, zeroRates, openReceipts, toUse] = await Promise.all([
    listOutward(ctx, range),
    gstAdvances.listForReturn(salesCtx, range),
    salesGst.countUnposted(salesCtx, range),
    rulesRepo.listAllRules(ctx.client),
    settingsRepo.listClassifications(ctx.client, ctx.companyId),
    settingsRepo.listUnitMappings(ctx.client, ctx.companyId),
    rulesRepo.listUqcCodes(ctx.client),
    hsnDescriptions(ctx),
    settingsService.readSettings(ctx),
    settingsService.listRateClassifications(ctx),
    gstAdvances.unreportedReceipts(salesCtx, range),
    gstAdvances.listToUse(salesCtx),
  ]);
  return {
    input: {
      period,
      range,
      documents,
      advances,
      ruleAsOf: ruleResolver(allRules),
      classifications: new Map(stored.map((s) => [s.taxRateId, s.category as GstSupplyCategory])),
      unitMappings: new Map(mappings.map((m) => [m.unit, m.uqc])),
      uqcCodes: new Set(uqc.map((c) => c.code)),
      hsnDescriptions: descriptions,
    },
    settings,
    unposted,
    advanceIssues: {
      unreported: openReceipts.map((r) => ({ id: r.voucherId, label: r.number ?? r.partyName, date: r.date, party: r.partyName })),
      toUse: toUse.filter((a) => a.date <= range.to).map((a) => ({ id: a.id, label: a.receiptNumber ?? a.partyName, date: a.date, party: a.partyName })),
    },
    zeroRateNames: new Map(zeroRates.items.map((r) => [r.taxRateId, r.name])),
  };
}
