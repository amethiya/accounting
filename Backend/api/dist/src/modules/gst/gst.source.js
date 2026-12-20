import { periodRange } from '@books/shared';
import * as rulesRepo from './gst.rules.repository.js';
import * as settingsRepo from './gst.settings.repository.js';
import * as settingsService from './gst.settings.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as salesGst from '../sales/sales.gst.service.js';
/**
 * T-1902 D1/D9 - gathers everything one GSTR-1 computation needs: approved outward documents (through the sales
 * SERVICE), the effective-dated rules, the company's 0 % classifications and unit mappings, and HSN descriptions
 * (through the masters SERVICE). Read-only. Every query is company-scoped by the callee.
 */
export function ruleResolver(all) {
    const byKey = new Map();
    for (const r of all) {
        const list = byKey.get(r.key) ?? [];
        list.push(r);
        byKey.set(r.key, list); // newest first (the repository orders effective_from DESC)
    }
    return (key, asOf) => {
        const hit = byKey.get(key)?.find((r) => r.effectiveFrom <= asOf);
        if (!hit)
            throw new Error(`GST rule ${key} has no value in force on ${asOf}.`);
        return hit.value;
    };
}
async function hsnDescriptions(ctx) {
    const out = new Map();
    for (let page = 1;; page += 1) {
        const res = await mastersService.listHsnCodes(ctx.client, ctx.companyId, { page, pageSize: 200, status: 'all' });
        for (const h of res.data)
            out.set(h.code, h.description);
        if (page * 200 >= res.total)
            break;
    }
    return out;
}
export async function loadGstSource(ctx, period) {
    const range = periodRange(period);
    const salesCtx = { client: ctx.client, companyId: ctx.companyId };
    const [documents, unposted, allRules, stored, mappings, uqc, descriptions, settings, zeroRates] = await Promise.all([
        salesGst.listOutwardDocuments(salesCtx, range),
        salesGst.countUnposted(salesCtx, range),
        rulesRepo.listAllRules(ctx.client),
        settingsRepo.listClassifications(ctx.client, ctx.companyId),
        settingsRepo.listUnitMappings(ctx.client, ctx.companyId),
        rulesRepo.listUqcCodes(ctx.client),
        hsnDescriptions(ctx),
        settingsService.readSettings(ctx),
        settingsService.listRateClassifications(ctx),
    ]);
    return {
        input: {
            period,
            range,
            documents,
            ruleAsOf: ruleResolver(allRules),
            classifications: new Map(stored.map((s) => [s.taxRateId, s.category])),
            unitMappings: new Map(mappings.map((m) => [m.unit, m.uqc])),
            uqcCodes: new Set(uqc.map((c) => c.code)),
            hsnDescriptions: descriptions,
        },
        settings,
        unposted,
        zeroRateNames: new Map(zeroRates.items.map((r) => [r.taxRateId, r.name])),
    };
}
//# sourceMappingURL=gst.source.js.map