import { GST_RULE_DEFS, gstRuleDef, isValidGstRuleValue, normalizeGstRuleValue, } from '@books/shared';
import * as repo from './gst.rules.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
/**
 * T-1901 D1/D2/D9 (Q-GST-18 A): effective-dated statutory values. A rule resolves AS OF a date (the row with the
 * greatest `effective_from <= asOf`), so an old period keeps the value that applied then. Rows are append-only.
 */
/** Today's date in IST, `YYYY-MM-DD`. */
export function todayIst(now = Date.now()) {
    return new Date(now + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
/** The value of one rule in force on `asOf`. Null only if no row has started by then (not the case for seeded keys). */
export async function getRule(client, key, asOf) {
    return repo.findRuleAsOf(client, key, asOf);
}
export async function getRulesAsOf(client, asOf) {
    const date = asOf ?? todayIst();
    const rows = await repo.resolveAll(client, date);
    const values = {};
    for (const r of rows)
        values[r.key] = r.value;
    return { asOf: date, values };
}
export async function listUqcCodes(client) {
    return repo.listUqcCodes(client);
}
export async function listRules(client) {
    const all = await repo.listAllRules(client);
    const today = todayIst();
    const rules = [];
    for (const def of GST_RULE_DEFS) {
        const history = all.filter((r) => r.key === def.key); // newest first
        if (history.length === 0)
            continue;
        const current = history.find((r) => r.effectiveFrom <= today) ?? history[history.length - 1];
        rules.push({ key: def.key, current, history });
    }
    return { rules };
}
export async function addRule(ctx, body) {
    const def = gstRuleDef(body.key);
    if (!def)
        throw new AppError('GST_RULE_KEY_UNKNOWN');
    if (!isValidGstRuleValue(def, body.value))
        throw new AppError('GST_RULE_VALUE_INVALID', { key: def.key, kind: def.kind });
    if (await repo.ruleExists(ctx.client, def.key, body.effectiveFrom))
        throw new AppError('GST_RULE_DUPLICATE');
    const value = normalizeGstRuleValue(def, body.value);
    await repo.insertRule(ctx.client, { key: def.key, effectiveFrom: body.effectiveFrom, value, note: body.note, userId: ctx.actor.userId });
    await recordOn(ctx.client, {
        action: AUDIT_ACTIONS.GST_RULE_ADDED,
        scopeType: 'platform',
        entityType: 'gst_rule',
        entityId: def.key,
        summary: { key: def.key, effectiveFrom: body.effectiveFrom, value },
    }, ctx.actor);
    return listRules(ctx.client);
}
//# sourceMappingURL=gst.rules.service.js.map