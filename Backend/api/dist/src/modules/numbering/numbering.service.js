import { GST_DOCUMENT_NUMBER_MAX, SERIES_KEYS } from '@books/shared';
import { DEFAULT_SERIES } from './numbering.defaults.js';
import * as repo from './numbering.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
function formatNumber(prefix, token, value, padWidth) {
    return `${prefix}/${token}/${value.padStart(padWidth, '0')}`;
}
function isPrefixViolation(err) {
    const e = err;
    return e?.code === '23505' && (e.constraint ?? '').endsWith('prefix_key');
}
export async function allocate(client, input) {
    const defaults = input.defaults ?? DEFAULT_SERIES[input.seriesKey];
    if (!defaults) {
        throw new Error(`numbering.allocate: no default series for "${input.seriesKey}"; the calling module must pass defaults.`);
    }
    // Order of precedence for a missing FY row (T-0902 D1): company template, caller's defaults, built-in default.
    try {
        await repo.insertSeriesIfAbsent(client, input.companyId, input.financialYearId, input.seriesKey, defaults);
    }
    catch (err) {
        if (isPrefixViolation(err))
            throw new AppError('NUMBERING_PREFIX_TAKEN', { seriesKey: input.seriesKey }, { cause: err });
        throw err;
    }
    const series = await repo.lockSeries(client, input.companyId, input.financialYearId, input.seriesKey);
    await repo.advanceSeries(client, series.id);
    return {
        number: formatNumber(series.prefix, input.fyToken, series.nextValue, series.padWidth),
        seriesKey: input.seriesKey,
        seq: Number.parseInt(series.nextValue, 10),
    };
}
function fyTokenOf(fy) {
    const ys = fy.startDate.slice(0, 4);
    const ye = fy.endDate.slice(0, 4);
    const yy = (y) => y.slice(2);
    return ys === ye ? yy(ys) : `${yy(ys)}-${yy(ye)}`;
}
function definitionOf(seriesKey) {
    const def = SERIES_KEYS.find((s) => s.key === seriesKey);
    if (!def)
        throw new AppError('NUMBERING_SERIES_KEY_UNKNOWN', { seriesKey });
    return def;
}
/** D4: the longest number the series can produce must fit a GST document number. */
function assertLength(def, prefix, token, padWidth, startValue) {
    if (!def.gstDocument)
        return;
    const length = prefix.length + 1 + token.length + 1 + Math.max(padWidth, startValue.length);
    if (length > GST_DOCUMENT_NUMBER_MAX)
        throw new AppError('NUMBERING_NUMBER_TOO_LONG', { max: GST_DOCUMENT_NUMBER_MAX, length });
}
function effectiveTemplates(templates) {
    const byKey = new Map(templates.map((t) => [t.seriesKey, t]));
    return new Map(SERIES_KEYS.map((def) => {
        const t = byKey.get(def.key);
        return [def.key, t ? { prefix: t.prefix, padWidth: t.padWidth, isDefault: false } : { prefix: def.defaultPrefix, padWidth: def.defaultPadWidth, isDefault: true }];
    }));
}
/** The token form of this company's financial years (2 chars for a calendar-year FY, else 5); 5 if none yet (the longer). */
function companyTokenOf(years) {
    return years[0] ? fyTokenOf(years[0]) : '00-00';
}
async function buildView(ctx) {
    const [templates, years, rows] = await Promise.all([
        repo.listTemplates(ctx.client, ctx.companyId),
        repo.listFinancialYears(ctx.client, ctx.companyId),
        repo.listSeriesRows(ctx.client, ctx.companyId),
    ]);
    const eff = effectiveTemplates(templates);
    const rowAt = new Map(rows.map((r) => [`${r.financialYearId}|${r.seriesKey}`, r]));
    return {
        templates: SERIES_KEYS.map((def) => {
            const e = eff.get(def.key);
            return {
                seriesKey: def.key,
                labelKey: def.labelKey,
                prefix: e.prefix,
                padWidth: e.padWidth,
                isDefault: e.isDefault,
                gstDocument: def.gstDocument,
                maxLength: def.gstDocument ? GST_DOCUMENT_NUMBER_MAX : null,
            };
        }),
        years: years.map((fy) => {
            const token = fyTokenOf(fy);
            return {
                financialYear: { id: fy.id, label: fy.label, token, status: fy.status },
                series: SERIES_KEYS.map((def) => {
                    const row = rowAt.get(`${fy.id}|${def.key}`);
                    const e = eff.get(def.key);
                    const prefix = row?.prefix ?? e.prefix;
                    const padWidth = row?.padWidth ?? e.padWidth;
                    const startValue = row?.startValue ?? '1';
                    const nextValue = row?.nextValue ?? '1';
                    const issued = BigInt(nextValue) - BigInt(startValue);
                    return {
                        seriesKey: def.key,
                        exists: row !== undefined,
                        prefix,
                        padWidth,
                        startValue,
                        nextValue,
                        issuedCount: issued.toString(),
                        lastNumber: issued > 0n ? formatNumber(prefix, token, (BigInt(nextValue) - 1n).toString(), padWidth) : null,
                        nextNumber: formatNumber(prefix, token, nextValue, padWidth),
                        editable: fy.status === 'open' && issued === 0n,
                    };
                }),
            };
        }),
    };
}
export async function listSeries(ctx) {
    return buildView(ctx);
}
export async function setTemplate(ctx, seriesKey, body) {
    const def = definitionOf(seriesKey);
    const [templates, years] = await Promise.all([repo.listTemplates(ctx.client, ctx.companyId), repo.listFinancialYears(ctx.client, ctx.companyId)]);
    assertLength(def, body.prefix, companyTokenOf(years), body.padWidth, '1');
    const eff = effectiveTemplates(templates);
    const lower = body.prefix.toLowerCase();
    const clash = [...eff.entries()].some(([key, e]) => key !== seriesKey && e.prefix.toLowerCase() === lower) ||
        (await repo.templatePrefixClashesWithRows(ctx.client, ctx.companyId, seriesKey, body.prefix));
    if (clash)
        throw new AppError('NUMBERING_PREFIX_TAKEN', { seriesKey });
    const before = eff.get(seriesKey);
    try {
        await repo.upsertTemplate(ctx.client, ctx.companyId, { seriesKey, prefix: body.prefix, padWidth: body.padWidth }, ctx.actor.userId);
    }
    catch (err) {
        if (isPrefixViolation(err))
            throw new AppError('NUMBERING_PREFIX_TAKEN', { seriesKey }, { cause: err });
        throw err;
    }
    await recordOn(ctx.client, {
        action: AUDIT_ACTIONS.NUMBERING_TEMPLATE_CHANGED,
        scopeType: 'company',
        scopeId: ctx.companyId,
        companyId: ctx.companyId,
        entityType: 'company_series_template',
        entityId: ctx.companyId,
        summary: {
            seriesKey,
            fromPrefix: before.prefix,
            toPrefix: body.prefix,
            fromPadWidth: before.padWidth,
            toPadWidth: body.padWidth,
        },
    }, ctx.actor);
    return buildView(ctx);
}
export async function setYearSeries(ctx, financialYearId, seriesKey, body) {
    const def = definitionOf(seriesKey);
    const fy = await repo.findFinancialYear(ctx.client, ctx.companyId, financialYearId);
    if (!fy)
        throw new AppError('NUMBERING_FY_NOT_FOUND');
    if (fy.status === 'closed')
        throw new AppError('NUMBERING_FY_CLOSED', { label: fy.label });
    const token = fyTokenOf(fy);
    assertLength(def, body.prefix, token, body.padWidth, body.startValue);
    // Insert-if-absent from the template, then take the same row lock `allocate` takes:
    // an edit and a concurrent allocation serialise, and whichever commits first wins (D5).
    const defaults = DEFAULT_SERIES[seriesKey];
    try {
        await repo.insertSeriesIfAbsent(ctx.client, ctx.companyId, fy.id, seriesKey, defaults);
    }
    catch (err) {
        if (isPrefixViolation(err))
            throw new AppError('NUMBERING_PREFIX_TAKEN', { seriesKey }, { cause: err });
        throw err;
    }
    const row = await repo.lockSeries(ctx.client, ctx.companyId, fy.id, seriesKey);
    if (row.nextValue !== row.startValue) {
        throw new AppError('NUMBERING_SERIES_IN_USE', {
            seriesKey,
            lastNumber: formatNumber(row.prefix, token, (BigInt(row.nextValue) - 1n).toString(), row.padWidth),
        });
    }
    const [templates, yearRows] = await Promise.all([repo.listTemplates(ctx.client, ctx.companyId), repo.listSeriesRows(ctx.client, ctx.companyId, fy.id)]);
    const eff = effectiveTemplates(templates);
    const rowByKey = new Map(yearRows.map((r) => [r.seriesKey, r]));
    const lower = body.prefix.toLowerCase();
    const clash = SERIES_KEYS.some((d) => d.key !== seriesKey && (rowByKey.get(d.key)?.prefix ?? eff.get(d.key).prefix).toLowerCase() === lower);
    if (clash)
        throw new AppError('NUMBERING_PREFIX_TAKEN', { seriesKey });
    try {
        await repo.updateUnissuedSeries(ctx.client, row.id, body, ctx.actor.userId);
    }
    catch (err) {
        if (isPrefixViolation(err))
            throw new AppError('NUMBERING_PREFIX_TAKEN', { seriesKey }, { cause: err });
        throw err;
    }
    await recordOn(ctx.client, {
        action: AUDIT_ACTIONS.NUMBERING_YEAR_SERIES_CHANGED,
        scopeType: 'company',
        scopeId: ctx.companyId,
        companyId: ctx.companyId,
        entityType: 'number_series',
        entityId: row.id,
        summary: {
            seriesKey,
            financialYear: fy.label,
            fromPrefix: row.prefix,
            toPrefix: body.prefix,
            fromPadWidth: row.padWidth,
            toPadWidth: body.padWidth,
            fromStartValue: row.startValue,
            toStartValue: body.startValue,
        },
    }, ctx.actor);
    return buildView(ctx);
}
//# sourceMappingURL=numbering.service.js.map