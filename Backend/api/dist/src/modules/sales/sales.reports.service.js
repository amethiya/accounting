import { REGISTER_MAX_DAYS, } from '@books/shared';
import { Decimal } from 'decimal.js';
import * as repo from './sales.reports.repository.js';
import { AppError } from '../../common/errors.js';
const amount = (v) => new Decimal(v).toFixed(2);
const qty = (v) => new Decimal(v).toFixed(4);
function isValidIsoDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m)
        return false;
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}
/** Both dates real, `dateFrom <= dateTo`, and at most `REGISTER_MAX_DAYS` days inclusive (D7). */
export function assertRegisterRange(dateFrom, dateTo) {
    const issues = {};
    if (!isValidIsoDate(dateFrom))
        issues.dateFrom = [{ code: 'DATE_INVALID' }];
    if (!isValidIsoDate(dateTo))
        issues.dateTo = [{ code: 'DATE_INVALID' }];
    if (Object.keys(issues).length === 0 && dateFrom > dateTo)
        issues.dateTo = [{ code: 'DATE_RANGE_INVALID' }];
    if (Object.keys(issues).length > 0)
        throw new AppError('ACCOUNTING_RANGE_INVALID', undefined, { fieldIssues: issues });
    const days = Math.round((Date.parse(`${dateTo}T00:00:00Z`) - Date.parse(`${dateFrom}T00:00:00Z`)) / 86_400_000) + 1;
    if (days > REGISTER_MAX_DAYS) {
        throw new AppError('REPORTS_RANGE_TOO_LONG', { maxDays: REGISTER_MAX_DAYS }, { fieldIssues: { dateTo: [{ code: 'TOO_LARGE' }] } });
    }
}
const paging = (page, pageSize) => ({ limit: pageSize, offset: (page - 1) * pageSize });
function envelope(total, page, pageSize) {
    return { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}
function metaOf(key, dateFrom, dateTo) {
    return { key, generatedAt: new Date().toISOString(), range: { from: dateFrom, to: dateTo }, currency: 'INR', warnings: [] };
}
export async function salesRegister(ctx, q) {
    assertRegisterRange(q.dateFrom, q.dateTo);
    const f = {
        companyId: ctx.companyId,
        dateFrom: q.dateFrom,
        dateTo: q.dateTo,
        customerId: q.customerId,
        includeVoided: q.includeVoided,
        groupBy: q.groupBy,
    };
    const [rows, totals, groups] = await Promise.all([
        repo.listSalesRegister(ctx.client, f, paging(q.page, q.pageSize)),
        repo.salesRegisterTotals(ctx.client, f),
        repo.salesRegisterGroups(ctx.client, f),
    ]);
    const sums = (r) => ({
        taxable: amount(r.taxable),
        cgst: amount(r.cgst),
        sgst: amount(r.sgst),
        igst: amount(r.igst),
        cess: amount(r.cess),
        roundOff: amount(r.round_off),
        total: amount(r.total),
    });
    return {
        data: rows.map((r) => ({
            id: r.id,
            number: r.number,
            date: r.date,
            dueDate: r.due_date,
            customerId: r.customer_id,
            customerName: r.customer_name,
            customerGstin: r.customer_gstin,
            taxRegime: r.tax_regime,
            taxable: amount(r.taxable),
            cgst: amount(r.cgst),
            sgst: amount(r.sgst),
            igst: amount(r.igst),
            cess: amount(r.cess),
            roundOff: amount(r.round_off),
            total: amount(r.total),
            status: r.status,
            voucherId: r.voucher_id,
        })),
        ...envelope(Number(totals.count), q.page, q.pageSize),
        totals: sums(totals),
        groups: groups.map((g) => ({ key: g.key, label: g.label, totals: sums(g) })),
        meta: metaOf('sales_register', q.dateFrom, q.dateTo),
    };
}
export async function salesReturnsRegister(ctx, q) {
    assertRegisterRange(q.dateFrom, q.dateTo);
    const f = {
        companyId: ctx.companyId,
        dateFrom: q.dateFrom,
        dateTo: q.dateTo,
        customerId: q.customerId,
        kind: q.kind,
        includeVoided: q.includeVoided,
    };
    const [rows, totals] = await Promise.all([repo.listReturns(ctx.client, f, paging(q.page, q.pageSize)), repo.returnsTotals(ctx.client, f)]);
    return {
        data: rows.map((r) => ({
            id: r.id,
            number: r.number,
            date: r.date,
            customerId: r.customer_id,
            customerName: r.customer_name,
            customerGstin: r.customer_gstin,
            kind: r.kind ?? 'return',
            originalInvoiceId: r.original_invoice_id,
            originalInvoiceNumber: r.original_invoice_number,
            reason: r.reason,
            taxable: amount(r.taxable),
            cgst: amount(r.cgst),
            sgst: amount(r.sgst),
            igst: amount(r.igst),
            cess: amount(r.cess),
            total: amount(r.total),
            status: r.status,
        })),
        ...envelope(Number(totals.count), q.page, q.pageSize),
        totals: {
            taxable: amount(totals.taxable),
            cgst: amount(totals.cgst),
            sgst: amount(totals.sgst),
            igst: amount(totals.igst),
            cess: amount(totals.cess),
            total: amount(totals.total),
        },
        meta: metaOf('sales_returns_register', q.dateFrom, q.dateTo),
    };
}
export async function itemWiseSales(ctx, q) {
    assertRegisterRange(q.dateFrom, q.dateTo);
    const f = { companyId: ctx.companyId, dateFrom: q.dateFrom, dateTo: q.dateTo, customerId: q.customerId, sort: q.sort };
    const [rows, totals] = await Promise.all([repo.listItems(ctx.client, f, paging(q.page, q.pageSize)), repo.itemTotals(ctx.client, f)]);
    return {
        data: rows.map((r) => ({
            itemId: r.item_id,
            itemName: r.item_name,
            hsnCode: r.hsn_code,
            unit: r.unit,
            salesQty: qty(r.sales_qty),
            salesTaxable: amount(r.sales_taxable),
            returnQty: qty(r.return_qty),
            returnTaxable: amount(r.return_taxable),
            netQty: qty(r.net_qty),
            netTaxable: amount(r.net_taxable),
            tax: amount(r.tax),
            invoiceCount: Number(r.invoice_count),
        })),
        ...envelope(Number(totals.count), q.page, q.pageSize),
        totals: {
            salesQty: qty(totals.sales_qty),
            salesTaxable: amount(totals.sales_taxable),
            returnQty: qty(totals.return_qty),
            returnTaxable: amount(totals.return_taxable),
            netQty: qty(totals.net_qty),
            netTaxable: amount(totals.net_taxable),
            tax: amount(totals.tax),
        },
        meta: metaOf('item_wise_sales', q.dateFrom, q.dateTo),
    };
}
export async function customerSummary(ctx, q) {
    assertRegisterRange(q.dateFrom, q.dateTo);
    const f = { companyId: ctx.companyId, dateFrom: q.dateFrom, dateTo: q.dateTo, sort: q.sort };
    const [rows, totals] = await Promise.all([repo.listCustomers(ctx.client, f, paging(q.page, q.pageSize)), repo.customerTotals(ctx.client, f)]);
    return {
        data: rows.map((r) => ({
            customerId: r.customer_id,
            name: r.name,
            gstin: r.gstin,
            invoiceCount: Number(r.invoice_count),
            taxable: amount(r.taxable),
            tax: amount(r.tax),
            total: amount(r.total),
            returnsTotal: amount(r.returns_total),
            netTotal: amount(r.net_total),
        })),
        ...envelope(Number(totals.count), q.page, q.pageSize),
        totals: {
            invoiceCount: Number(totals.invoice_count),
            taxable: amount(totals.taxable),
            tax: amount(totals.tax),
            total: amount(totals.total),
            returnsTotal: amount(totals.returns_total),
            netTotal: amount(totals.net_total),
        },
        meta: metaOf('customer_summary', q.dateFrom, q.dateTo),
    };
}
export async function quotationRegister(ctx, q) {
    assertRegisterRange(q.dateFrom, q.dateTo);
    const f = { companyId: ctx.companyId, dateFrom: q.dateFrom, dateTo: q.dateTo, customerId: q.customerId, outcome: q.outcome };
    const [rows, totals] = await Promise.all([repo.listQuotations(ctx.client, f, paging(q.page, q.pageSize)), repo.quotationTotals(ctx.client, f)]);
    const conversions = await repo.listConversions(ctx.client, ctx.companyId, rows.map((r) => r.id));
    const byQuotation = new Map();
    for (const c of conversions) {
        byQuotation.set(c.quotation_id, [...(byQuotation.get(c.quotation_id) ?? []), { type: c.doc_type, id: c.id, number: c.number }]);
    }
    return {
        data: rows.map((r) => ({
            id: r.id,
            number: r.number,
            date: r.date,
            validUntil: r.valid_until,
            customerId: r.customer_id,
            customerName: r.customer_name,
            total: amount(r.total),
            outcome: r.outcome,
            expired: r.expired,
            convertedTo: byQuotation.get(r.id) ?? [],
        })),
        ...envelope(Number(totals.count), q.page, q.pageSize),
        totals: { total: amount(totals.total) },
        meta: metaOf('quotation_register', q.dateFrom, q.dateTo),
    };
}
/**
 * T-1710 D2: the invoices that may be open as at `asOf` (posted, dated on or before it) with the credit notes
 * dated on or before it, uncapped: read in keyset pages of 5,000 and returned together. The reports module
 * combines these with banking's as-at allocation sums; sales takes no part in that arithmetic.
 */
export async function listInvoicesForAgeing(ctx, args) {
    const out = [];
    let after = null;
    for (;;) {
        const page = await repo.listInvoicesForAgeing(ctx.client, ctx.companyId, args.asOf, args.partyIds ?? null, after);
        for (const r of page) {
            out.push({
                id: r.id, number: r.number, date: r.date, dueDate: r.due_date, partyId: r.party_id, partyName: r.party_name,
                status: r.status, partyAmount: r.total, adjustments: r.adjustments,
            });
        }
        if (page.length < repo.AGEING_PAGE)
            return out;
        after = page[page.length - 1].id;
    }
}
//# sourceMappingURL=sales.reports.service.js.map