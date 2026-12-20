import { GSTR1_SECTIONS, } from '@books/shared';
import { buildGstr1Working } from './gst.gstr1.working.js';
import { computeChecks } from './gst.readiness.service.js';
import { assertGstRegistered, assertValidPeriod } from './gst.settings.service.js';
import { AppError } from '../../common/errors.js';
/** T-1902 D8/D9: the GSTR-1 summary and section pages, both cut from one `buildGstr1Working` pass. */
export async function getSummary(ctx, period) {
    assertValidPeriod(period);
    const company = await assertGstRegistered(ctx);
    const { source, working } = await buildGstr1Working(ctx, period);
    const { input, settings } = source;
    const checks = computeChecks(source, working).map(({ code, severity, count }) => ({ code, severity, count }));
    const asOf = input.range.to;
    const minKey = settings.aatoBand === 'above_5cr' ? 'hsn_min_digits_above_5cr' : 'hsn_min_digits_upto_5cr';
    return {
        period,
        range: { from: input.range.from, to: input.range.to },
        company: { gstin: company.gstin, legalName: company.name, stateCode: company.stateCode },
        sections: working.sections,
        totals: working.totals,
        checks,
        rulesUsed: {
            b2clThreshold: input.ruleAsOf('b2cl_invoice_threshold', asOf),
            creditNoteDeadline: input.ruleAsOf('credit_note_deadline', asOf),
            hsnMinDigits: Number(input.ruleAsOf(minKey, asOf)),
            hsnSplit: working.hsnSplit,
        },
        generatedAt: new Date().toISOString(),
    };
}
const isSection = (s) => GSTR1_SECTIONS.includes(s);
function matches(section, row, needle) {
    const fields = section === 'hsn'
        ? ['hsn', 'description']
        : section === 'docs'
            ? ['seriesKey', 'from', 'to']
            : section === 'b2cs'
                ? ['placeOfSupply']
                : section === 'nil'
                    ? ['supplyType']
                    : ['number', 'counterpartyName', 'counterpartyGstin', 'original.number'];
    return fields.some((f) => {
        const v = f.includes('.') ? row.original?.number : row[f];
        return typeof v === 'string' && v.toLowerCase().includes(needle);
    });
}
export function pageRows(working, section, query) {
    const needle = query.search?.toLowerCase();
    const all = working.rows[section];
    const filtered = needle ? all.filter((r) => matches(section, r, needle)) : all;
    const start = (query.page - 1) * query.pageSize;
    const totals = working.sections.find((s) => s.section === section);
    return { section, rows: filtered.slice(start, start + query.pageSize), total: filtered.length, totals };
}
export async function getSection(ctx, section, query) {
    if (!isSection(section))
        throw new AppError('GST_SECTION_UNKNOWN');
    assertValidPeriod(query.period);
    await assertGstRegistered(ctx);
    const { working } = await buildGstr1Working(ctx, query.period);
    return pageRows(working, section, query);
}
//# sourceMappingURL=gst.gstr1.service.js.map