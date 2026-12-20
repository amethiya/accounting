import { EXPORT_ROW_LIMIT, itemWisePurchasesQuery, purchaseRegisterQuery, purchaseReturnsRegisterQuery, supplierSummaryQuery, } from '@books/shared';
import { defineReport, registerReport } from './reports.registry.js';
import { moneyOrBlank } from './reports.table.js';
import { AppError } from '../../common/errors.js';
import * as mastersService from '../masters/masters.service.js';
import * as purchaseReports from '../purchase/purchase.reports.service.js';
/**
 * T-1707 - the four purchase registers. `run` only calls the purchase module's read service (the same functions
 * the JSON routes use); with `{ export: true }` it asks for one page of the export limit plus one and refuses a
 * larger report. `toTable` lays the typed data out as the neutral table; every total and subtotal row uses the
 * service's own SQL totals, never a re-sum, so the file matches the JSON to the paisa.
 */
const purchase = (ctx) => ({ client: ctx.client, companyId: ctx.companyId });
const EXPORT_PAGE = { page: 1, pageSize: EXPORT_ROW_LIMIT + 1 };
function guardTotal(total) {
    if (total > EXPORT_ROW_LIMIT)
        throw new AppError('REPORTS_EXPORT_TOO_LARGE', { rows: total, limit: EXPORT_ROW_LIMIT });
}
const label = (labelKey) => ({ labelKey });
const yes = (labelKey) => ({ labelKey, valueKey: 'value.yes' });
async function supplierFilter(ctx, supplierId) {
    if (!supplierId)
        return [];
    const name = await mastersService.getParty(ctx.client, ctx.companyId, supplierId).then((p) => p.name, () => supplierId);
    return [{ labelKey: 'filter.supplier', value: name }];
}
const statusCell = (status) => (status === 'voided' ? label('status.voided') : null);
// ---------------------------------------------------------- purchase register
registerReport(defineReport({
    key: 'purchase_register',
    params: purchaseRegisterQuery,
    run: async (ctx, params, _caller, opts) => {
        if (!opts?.export)
            return purchaseReports.purchaseRegister(purchase(ctx), params);
        const data = await purchaseReports.purchaseRegister(purchase(ctx), { ...params, ...EXPORT_PAGE });
        guardTotal(data.total);
        return data;
    },
    toTable: async (ctx, data, params) => {
        const columns = [
            { key: 'date', labelKey: 'col.date', kind: 'date' },
            { key: 'number', labelKey: 'col.billNumber', kind: 'text' },
            { key: 'supplier', labelKey: 'col.supplier', kind: 'text' },
            { key: 'gstin', labelKey: 'col.gstin', kind: 'text' },
            { key: 'supplierBillNumber', labelKey: 'col.supplierBillNumber', kind: 'text' },
            { key: 'supplierBillDate', labelKey: 'col.supplierBillDate', kind: 'date' },
            { key: 'rcm', labelKey: 'col.reverseCharge', kind: 'text' },
            { key: 'taxable', labelKey: 'col.taxable', kind: 'money' },
            { key: 'cgst', labelKey: 'col.cgst', kind: 'money' },
            { key: 'sgst', labelKey: 'col.sgst', kind: 'money' },
            { key: 'igst', labelKey: 'col.igst', kind: 'money' },
            { key: 'cess', labelKey: 'col.cess', kind: 'money' },
            { key: 'rcmTax', labelKey: 'col.rcmTax', kind: 'money' },
            { key: 'itc', labelKey: 'col.itc', kind: 'money' },
            { key: 'costTax', labelKey: 'col.costTax', kind: 'money' },
            { key: 'roundOff', labelKey: 'col.roundOff', kind: 'signed_money' },
            { key: 'total', labelKey: 'col.total', kind: 'money' },
            ...(params.includeVoided ? [{ key: 'status', labelKey: 'col.status', kind: 'text' }] : []),
        ];
        const groupOf = (r) => (params.groupBy === 'month' ? r.date.slice(0, 7) : r.supplierId);
        const groups = new Map(data.groups.map((g) => [g.key, g]));
        const rows = [];
        let current = null;
        const closeGroup = () => {
            const g = current === null ? undefined : groups.get(current);
            if (g)
                rows.push({ kind: 'subtotal', depth: 1, cells: { supplier: label('row.subtotal'), ...g.totals } });
        };
        for (const r of data.data) {
            if (params.groupBy !== 'none') {
                const key = groupOf(r);
                if (key !== current) {
                    closeGroup();
                    current = key;
                    rows.push({ kind: 'group', depth: 0, cells: { supplier: groups.get(key)?.label ?? key } });
                }
            }
            rows.push({
                kind: 'data',
                depth: params.groupBy === 'none' ? 0 : 1,
                cells: {
                    date: r.date,
                    number: r.number,
                    supplier: r.supplierName,
                    gstin: r.supplierGstin,
                    supplierBillNumber: r.supplierBillNumber,
                    supplierBillDate: r.supplierBillDate,
                    rcm: r.reverseCharge ? label('value.yes') : null,
                    taxable: r.taxable,
                    cgst: moneyOrBlank(r.cgst),
                    sgst: moneyOrBlank(r.sgst),
                    igst: moneyOrBlank(r.igst),
                    cess: moneyOrBlank(r.cess),
                    rcmTax: moneyOrBlank(r.rcmTax),
                    itc: moneyOrBlank(r.itc),
                    costTax: moneyOrBlank(r.costTax),
                    roundOff: moneyOrBlank(r.roundOff),
                    total: r.total,
                    ...(params.includeVoided ? { status: statusCell(r.status) } : {}),
                },
            });
        }
        closeGroup();
        rows.push({ kind: 'total', depth: 0, cells: { supplier: label('row.total'), ...data.totals } });
        return {
            titleKey: 'title.purchase_register',
            subtitle: {
                range: { from: params.dateFrom, to: params.dateTo },
                filters: [
                    ...(await supplierFilter(ctx, params.supplierId)),
                    ...(params.groupBy !== 'none' ? [{ labelKey: 'filter.groupBy', valueKey: `value.groupBy.${params.groupBy}` }] : []),
                    ...(params.includeVoided ? [yes('filter.includeVoidedDocs')] : []),
                ],
            },
            orientation: 'landscape',
            columns,
            rows,
            footnoteKeys: params.includeVoided ? ['footnote.voidedDocsExcluded'] : [],
        };
    },
}));
// -------------------------------------------------- purchase returns register
registerReport(defineReport({
    key: 'purchase_returns_register',
    params: purchaseReturnsRegisterQuery,
    run: async (ctx, params, _caller, opts) => {
        if (!opts?.export)
            return purchaseReports.purchaseReturnsRegister(purchase(ctx), params);
        const data = await purchaseReports.purchaseReturnsRegister(purchase(ctx), { ...params, ...EXPORT_PAGE });
        guardTotal(data.total);
        return data;
    },
    toTable: async (ctx, data, params) => {
        const columns = [
            { key: 'date', labelKey: 'col.date', kind: 'date' },
            { key: 'number', labelKey: 'col.debitNoteNumber', kind: 'text' },
            { key: 'supplier', labelKey: 'col.supplier', kind: 'text' },
            { key: 'gstin', labelKey: 'col.gstin', kind: 'text' },
            { key: 'kind', labelKey: 'col.debitNoteKind', kind: 'text' },
            { key: 'original', labelKey: 'col.originalBill', kind: 'text' },
            { key: 'reason', labelKey: 'col.reason', kind: 'text' },
            { key: 'taxable', labelKey: 'col.taxable', kind: 'money' },
            { key: 'cgst', labelKey: 'col.cgst', kind: 'money' },
            { key: 'sgst', labelKey: 'col.sgst', kind: 'money' },
            { key: 'igst', labelKey: 'col.igst', kind: 'money' },
            { key: 'cess', labelKey: 'col.cess', kind: 'money' },
            { key: 'itcReversed', labelKey: 'col.itcReversed', kind: 'money' },
            { key: 'total', labelKey: 'col.total', kind: 'money' },
            ...(params.includeVoided ? [{ key: 'status', labelKey: 'col.status', kind: 'text' }] : []),
        ];
        const rows = data.data.map((r) => ({
            kind: 'data',
            depth: 0,
            cells: {
                date: r.date,
                number: r.number,
                supplier: r.supplierName,
                gstin: r.supplierGstin,
                kind: label(`debitNoteKind.${r.kind}`),
                original: r.originalBillNumber,
                reason: r.reason,
                taxable: r.taxable,
                cgst: moneyOrBlank(r.cgst),
                sgst: moneyOrBlank(r.sgst),
                igst: moneyOrBlank(r.igst),
                cess: moneyOrBlank(r.cess),
                itcReversed: moneyOrBlank(r.itcReversed),
                total: r.total,
                ...(params.includeVoided ? { status: statusCell(r.status) } : {}),
            },
        }));
        rows.push({ kind: 'total', depth: 0, cells: { supplier: label('row.total'), ...data.totals } });
        return {
            titleKey: 'title.purchase_returns_register',
            subtitle: {
                range: { from: params.dateFrom, to: params.dateTo },
                filters: [
                    ...(await supplierFilter(ctx, params.supplierId)),
                    ...(params.kind ? [{ labelKey: 'filter.kind', valueKey: `debitNoteKind.${params.kind}` }] : []),
                    ...(params.includeVoided ? [yes('filter.includeVoidedDocs')] : []),
                ],
            },
            orientation: 'landscape',
            columns,
            rows,
            footnoteKeys: params.includeVoided ? ['footnote.voidedDocsExcluded'] : [],
        };
    },
}));
// ------------------------------------------------------------ item-wise purchases
registerReport(defineReport({
    key: 'item_wise_purchases',
    params: itemWisePurchasesQuery,
    run: async (ctx, params, _caller, opts) => {
        if (!opts?.export)
            return purchaseReports.itemWisePurchases(purchase(ctx), params);
        const data = await purchaseReports.itemWisePurchases(purchase(ctx), { ...params, ...EXPORT_PAGE });
        guardTotal(data.total);
        return data;
    },
    toTable: async (ctx, data, params) => {
        const rows = data.data.map((r) => ({
            kind: 'data',
            depth: 0,
            cells: {
                item: r.itemName,
                hsn: r.hsnCode,
                unit: r.unit,
                purchaseQty: r.purchaseQty,
                purchaseTaxable: r.purchaseTaxable,
                returnQty: r.returnQty,
                returnTaxable: r.returnTaxable,
                netQty: r.netQty,
                netTaxable: r.netTaxable,
                tax: r.tax,
                averageRate: r.averageRate,
                bills: String(r.billCount),
            },
        }));
        rows.push({ kind: 'total', depth: 0, cells: { item: label('row.total'), ...data.totals } });
        return {
            titleKey: 'title.item_wise_purchases',
            subtitle: { range: { from: params.dateFrom, to: params.dateTo }, filters: await supplierFilter(ctx, params.supplierId) },
            orientation: 'landscape',
            columns: [
                { key: 'item', labelKey: 'col.item', kind: 'text' },
                { key: 'hsn', labelKey: 'col.hsn', kind: 'text' },
                { key: 'unit', labelKey: 'col.unit', kind: 'text' },
                { key: 'purchaseQty', labelKey: 'col.purchaseQty', kind: 'quantity' },
                { key: 'purchaseTaxable', labelKey: 'col.purchaseTaxable', kind: 'money' },
                { key: 'returnQty', labelKey: 'col.returnQty', kind: 'quantity' },
                { key: 'returnTaxable', labelKey: 'col.returnTaxable', kind: 'money' },
                { key: 'netQty', labelKey: 'col.netQty', kind: 'quantity' },
                { key: 'netTaxable', labelKey: 'col.netTaxable', kind: 'money' },
                { key: 'tax', labelKey: 'col.netTax', kind: 'money' },
                { key: 'averageRate', labelKey: 'col.averageRate', kind: 'quantity' },
                { key: 'bills', labelKey: 'col.bills', kind: 'count' },
            ],
            rows,
            footnoteKeys: ['footnote.itemWisePurchaseReturns'],
        };
    },
}));
// ----------------------------------------------------------- supplier summary
registerReport(defineReport({
    key: 'supplier_summary',
    params: supplierSummaryQuery,
    run: async (ctx, params, _caller, opts) => {
        if (!opts?.export)
            return purchaseReports.supplierSummary(purchase(ctx), params);
        const data = await purchaseReports.supplierSummary(purchase(ctx), { ...params, ...EXPORT_PAGE });
        guardTotal(data.total);
        return data;
    },
    toTable: async (_ctx, data, params) => {
        const rows = data.data.map((r) => ({
            kind: 'data',
            depth: 0,
            cells: {
                supplier: r.name,
                gstin: r.gstin,
                bills: String(r.billCount),
                taxable: r.taxable,
                tax: r.tax,
                itc: moneyOrBlank(r.itc),
                total: r.total,
                returns: moneyOrBlank(r.returnsTotal),
                net: r.netTotal,
            },
        }));
        rows.push({
            kind: 'total',
            depth: 0,
            cells: {
                supplier: label('row.total'),
                bills: String(data.totals.billCount),
                taxable: data.totals.taxable,
                tax: data.totals.tax,
                itc: data.totals.itc,
                total: data.totals.total,
                returns: data.totals.returnsTotal,
                net: data.totals.netTotal,
            },
        });
        return {
            titleKey: 'title.supplier_summary',
            subtitle: { range: { from: params.dateFrom, to: params.dateTo }, filters: [] },
            orientation: 'landscape',
            columns: [
                { key: 'supplier', labelKey: 'col.supplier', kind: 'text' },
                { key: 'gstin', labelKey: 'col.gstin', kind: 'text' },
                { key: 'bills', labelKey: 'col.bills', kind: 'count' },
                { key: 'taxable', labelKey: 'col.taxable', kind: 'money' },
                { key: 'tax', labelKey: 'col.tax', kind: 'money' },
                { key: 'itc', labelKey: 'col.itc', kind: 'money' },
                { key: 'total', labelKey: 'col.billTotal', kind: 'money' },
                { key: 'returns', labelKey: 'col.returns', kind: 'money' },
                { key: 'net', labelKey: 'col.netTotal', kind: 'money' },
            ],
            rows,
            footnoteKeys: [],
        };
    },
}));
//# sourceMappingURL=reports.purchase.definitions.js.map