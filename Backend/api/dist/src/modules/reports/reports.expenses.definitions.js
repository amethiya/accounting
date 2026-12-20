import { EXPENSE_ROW_CATEGORIES_MAX, EXPORT_ROW_LIMIT, expenseCategorySummaryQuery, expenseRegisterQuery, } from '@books/shared';
import { defineReport, registerReport } from './reports.registry.js';
import { moneyOrBlank } from './reports.table.js';
import { AppError } from '../../common/errors.js';
import * as expenseReports from '../expenses/expenses.reports.service.js';
import * as mastersService from '../masters/masters.service.js';
/**
 * T-1707 - the two expense reports. Same shape as the sales and purchase definitions: `run` calls the owning
 * module's read service, `toTable` uses its SQL totals as they are.
 */
const expenses = (ctx) => ({ client: ctx.client, companyId: ctx.companyId });
const EXPORT_PAGE = { page: 1, pageSize: EXPORT_ROW_LIMIT + 1 };
function guardTotal(total) {
    if (total > EXPORT_ROW_LIMIT)
        throw new AppError('REPORTS_EXPORT_TOO_LARGE', { rows: total, limit: EXPORT_ROW_LIMIT });
}
const label = (labelKey) => ({ labelKey });
const yes = (labelKey) => ({ labelKey, valueKey: 'value.yes' });
const statusCell = (status) => (status === 'voided' ? label('status.voided') : null);
async function namedFilter(labelKey, id, lookup) {
    if (!id)
        return [];
    return [{ labelKey, value: await lookup(id).catch(() => id) }];
}
// ----------------------------------------------------------- expense register
registerReport(defineReport({
    key: 'expense_register',
    params: expenseRegisterQuery,
    run: async (ctx, params, _caller, opts) => {
        if (!opts?.export)
            return expenseReports.expenseRegister(expenses(ctx), params);
        const data = await expenseReports.expenseRegister(expenses(ctx), { ...params, ...EXPORT_PAGE });
        guardTotal(data.total);
        return data;
    },
    toTable: async (ctx, data, params) => {
        const columns = [
            { key: 'date', labelKey: 'col.date', kind: 'date' },
            { key: 'number', labelKey: 'col.expenseNumber', kind: 'text' },
            { key: 'vendor', labelKey: 'col.vendor', kind: 'text' },
            { key: 'gstin', labelKey: 'col.gstin', kind: 'text' },
            { key: 'vendorBillNumber', labelKey: 'col.vendorBillNumber', kind: 'text' },
            { key: 'categories', labelKey: 'col.categories', kind: 'text' },
            { key: 'paymentMode', labelKey: 'col.paymentMode', kind: 'text' },
            { key: 'taxable', labelKey: 'col.taxable', kind: 'money' },
            { key: 'cgst', labelKey: 'col.cgst', kind: 'money' },
            { key: 'sgst', labelKey: 'col.sgst', kind: 'money' },
            { key: 'igst', labelKey: 'col.igst', kind: 'money' },
            { key: 'cess', labelKey: 'col.cess', kind: 'money' },
            { key: 'rcmTax', labelKey: 'col.rcmTax', kind: 'money' },
            { key: 'itc', labelKey: 'col.itc', kind: 'money' },
            { key: 'total', labelKey: 'col.total', kind: 'money' },
            ...(params.includeVoided ? [{ key: 'status', labelKey: 'col.status', kind: 'text' }] : []),
        ];
        const categoriesText = (names, count) => {
            if (names.length === 0)
                return null;
            const more = count - EXPENSE_ROW_CATEGORIES_MAX;
            return more > 0 ? `${names.join(', ')} +${more}` : names.join(', ');
        };
        const groups = new Map(data.groups.map((g) => [g.key, g]));
        const rows = [];
        let current = null;
        const monthGroups = params.groupBy === 'month';
        const closeGroup = () => {
            const g = current === null ? undefined : groups.get(current);
            if (g)
                rows.push({ kind: 'subtotal', depth: 1, cells: { vendor: label('row.subtotal'), ...g.totals } });
        };
        for (const r of data.data) {
            if (monthGroups) {
                const key = r.date.slice(0, 7);
                if (key !== current) {
                    closeGroup();
                    current = key;
                    rows.push({ kind: 'group', depth: 0, cells: { vendor: groups.get(key)?.label ?? key } });
                }
            }
            rows.push({
                kind: 'data',
                depth: monthGroups ? 1 : 0,
                cells: {
                    date: r.date,
                    number: r.number,
                    vendor: r.vendorName,
                    gstin: r.vendorGstin,
                    vendorBillNumber: r.vendorBillNumber,
                    categories: categoriesText(r.categories, r.categoryCount),
                    paymentMode: label(`paymentMode.${r.paymentMode}`),
                    taxable: r.taxable,
                    cgst: moneyOrBlank(r.cgst),
                    sgst: moneyOrBlank(r.sgst),
                    igst: moneyOrBlank(r.igst),
                    cess: moneyOrBlank(r.cess),
                    rcmTax: moneyOrBlank(r.rcmTax),
                    itc: moneyOrBlank(r.itc),
                    total: r.total,
                    ...(params.includeVoided ? { status: statusCell(r.status) } : {}),
                },
            });
        }
        closeGroup();
        rows.push({ kind: 'total', depth: 0, cells: { vendor: label('row.total'), ...data.totals } });
        // By category, every LINE adds to its own category, so the block follows the total as its own breakdown.
        if (params.groupBy === 'category' && data.groups.length > 0) {
            rows.push({ kind: 'note', depth: 0, cells: { vendor: label('row.byCategory') } });
            for (const g of data.groups)
                rows.push({ kind: 'subtotal', depth: 0, cells: { vendor: g.label, ...g.totals } });
        }
        return {
            titleKey: 'title.expense_register',
            subtitle: {
                range: { from: params.dateFrom, to: params.dateTo },
                filters: [
                    ...(await namedFilter('filter.category', params.categoryId, async (id) => {
                        const [c] = await mastersService.getExpenseCategoriesByIds(ctx.client, ctx.companyId, [id]);
                        return c?.name ?? id;
                    })),
                    ...(params.paymentMode ? [{ labelKey: 'filter.paymentMode', valueKey: `paymentMode.${params.paymentMode}` }] : []),
                    ...(await namedFilter('filter.supplier', params.supplierId, async (id) => (await mastersService.getParty(ctx.client, ctx.companyId, id)).name)),
                    ...(params.groupBy !== 'none' ? [{ labelKey: 'filter.groupBy', valueKey: `value.groupBy.${params.groupBy}` }] : []),
                    ...(params.includeVoided ? [yes('filter.includeVoidedDocs')] : []),
                ],
            },
            orientation: 'landscape',
            columns,
            rows,
            footnoteKeys: [
                ...(params.includeVoided ? ['footnote.voidedDocsExcluded'] : []),
                ...(params.groupBy === 'category' ? ['footnote.expenseByCategoryLines'] : []),
            ],
        };
    },
}));
// ------------------------------------------------------ expense category summary
registerReport(defineReport({
    key: 'expense_category_summary',
    params: expenseCategorySummaryQuery,
    run: async (ctx, params, _caller, opts) => {
        if (!opts?.export)
            return expenseReports.expenseCategorySummary(expenses(ctx), params);
        const data = await expenseReports.expenseCategorySummary(expenses(ctx), { ...params, ...EXPORT_PAGE });
        guardTotal(data.total);
        return data;
    },
    toTable: async (_ctx, data, params) => {
        const monthly = data.months.length > 0;
        const rows = data.data.map((r) => ({
            kind: 'data',
            depth: 0,
            cells: {
                category: r.name,
                ledger: r.ledgerName,
                expenses: String(r.expenseCount),
                taxable: r.taxable,
                tax: moneyOrBlank(r.tax),
                itc: moneyOrBlank(r.itc),
                total: r.total,
                ...Object.fromEntries(data.months.map((m, i) => [`m_${m}`, r.monthly ? moneyOrBlank(r.monthly[i] ?? '0') : null])),
            },
        }));
        rows.push({
            kind: 'total',
            depth: 0,
            cells: {
                category: label('row.total'),
                expenses: String(data.totals.expenseCount),
                taxable: data.totals.taxable,
                tax: data.totals.tax,
                itc: data.totals.itc,
                total: data.totals.total,
                ...Object.fromEntries(data.months.map((m, i) => [`m_${m}`, data.totals.monthly?.[i] ?? null])),
            },
        });
        return {
            titleKey: 'title.expense_category_summary',
            subtitle: {
                range: { from: params.dateFrom, to: params.dateTo },
                filters: monthly ? [{ labelKey: 'filter.columns', valueKey: 'value.columns.monthly' }] : [],
            },
            orientation: monthly ? 'landscape' : 'portrait',
            columns: [
                { key: 'category', labelKey: 'col.category', kind: 'text' },
                { key: 'ledger', labelKey: 'col.ledger', kind: 'text' },
                { key: 'expenses', labelKey: 'col.expenses', kind: 'count' },
                { key: 'taxable', labelKey: 'col.taxable', kind: 'money' },
                { key: 'tax', labelKey: 'col.tax', kind: 'money' },
                { key: 'itc', labelKey: 'col.itc', kind: 'money' },
                { key: 'total', labelKey: 'col.total', kind: 'money' },
                // The header of a month column is the month itself (`YYYY-MM`), which has no translation to look up.
                ...data.months.map((m) => ({ key: `m_${m}`, labelKey: m, kind: 'money' })),
            ],
            rows,
            footnoteKeys: data.meta.warnings.some((w) => w.code === 'REPORTS_ROUND_OFF_EXCLUDED') ? ['footnote.roundOffExcluded'] : [],
        };
    },
}));
//# sourceMappingURL=reports.expenses.definitions.js.map