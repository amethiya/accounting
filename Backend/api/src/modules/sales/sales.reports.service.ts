import {
  REGISTER_MAX_DAYS,
  type CustomerSummaryQuery,
  type CustomerSummaryResponse,
  type ItemWiseSalesQuery,
  type ItemWiseSalesResponse,
  type QuotationRegisterQuery,
  type QuotationRegisterResponse,
  type ReportKey,
  type ReportMeta,
  type SalesRegisterQuery,
  type SettlementBase,
  type SalesRegisterResponse,
  type SalesReturnsRegisterQuery,
  type SalesReturnsRegisterResponse,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';

import * as repo from './sales.reports.repository.js';
import { AppError } from '../../common/errors.js';

/**
 * T-1706 D8 - the sales registers' read service. The reports module calls only these five functions. Each is
 * company-filtered, reads POSTED documents only (D1), and takes every total from SQL `SUM` over NUMERIC. This
 * service takes no permission decisions: the reports module does (T-1701 D3).
 */
export interface SalesReportCtx {
  client: PoolClient;
  companyId: string;
}

const amount = (v: string): string => new Decimal(v).toFixed(2);
const qty = (v: string): string => new Decimal(v).toFixed(4);

function isValidIsoDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** Both dates real, `dateFrom <= dateTo`, and at most `REGISTER_MAX_DAYS` days inclusive (D7). */
export function assertRegisterRange(dateFrom: string, dateTo: string): void {
  const issues: Record<string, { code: 'DATE_INVALID' | 'DATE_RANGE_INVALID' }[]> = {};
  if (!isValidIsoDate(dateFrom)) issues.dateFrom = [{ code: 'DATE_INVALID' }];
  if (!isValidIsoDate(dateTo)) issues.dateTo = [{ code: 'DATE_INVALID' }];
  if (Object.keys(issues).length === 0 && dateFrom > dateTo) issues.dateTo = [{ code: 'DATE_RANGE_INVALID' }];
  if (Object.keys(issues).length > 0) throw new AppError('ACCOUNTING_RANGE_INVALID', undefined, { fieldIssues: issues });
  const days = Math.round((Date.parse(`${dateTo}T00:00:00Z`) - Date.parse(`${dateFrom}T00:00:00Z`)) / 86_400_000) + 1;
  if (days > REGISTER_MAX_DAYS) {
    throw new AppError('REPORTS_RANGE_TOO_LONG', { maxDays: REGISTER_MAX_DAYS }, { fieldIssues: { dateTo: [{ code: 'TOO_LARGE' }] } });
  }
}

export const paging = (page: number, pageSize: number): repo.Paging => ({ limit: pageSize, offset: (page - 1) * pageSize });

export function envelope(total: number, page: number, pageSize: number): { page: number; pageSize: number; total: number; totalPages: number } {
  return { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

export function metaOf(key: ReportKey, dateFrom: string, dateTo: string): ReportMeta {
  return { key, generatedAt: new Date().toISOString(), range: { from: dateFrom, to: dateTo }, currency: 'INR', warnings: [] };
}

export async function salesRegister(ctx: SalesReportCtx, q: SalesRegisterQuery): Promise<SalesRegisterResponse> {
  assertRegisterRange(q.dateFrom, q.dateTo);
  const f: repo.SalesRegisterFilter = {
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
  const sums = (r: Omit<repo.RegisterTotalsRecord, 'count'>) => ({
    taxable: amount(r.taxable),
    cgst: amount(r.cgst),
    sgst: amount(r.sgst),
    igst: amount(r.igst),
    cess: amount(r.cess),
    roundOff: amount(r.round_off),
    tcs: amount(r.tcs),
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
    tcs: amount(r.tcs),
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

export async function salesReturnsRegister(ctx: SalesReportCtx, q: SalesReturnsRegisterQuery): Promise<SalesReturnsRegisterResponse> {
  assertRegisterRange(q.dateFrom, q.dateTo);
  const f: repo.ReturnsFilter = {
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

export async function itemWiseSales(ctx: SalesReportCtx, q: ItemWiseSalesQuery): Promise<ItemWiseSalesResponse> {
  assertRegisterRange(q.dateFrom, q.dateTo);
  const f: repo.ItemFilter = { companyId: ctx.companyId, dateFrom: q.dateFrom, dateTo: q.dateTo, customerId: q.customerId, sort: q.sort };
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

export async function customerSummary(ctx: SalesReportCtx, q: CustomerSummaryQuery): Promise<CustomerSummaryResponse> {
  assertRegisterRange(q.dateFrom, q.dateTo);
  const f: repo.CustomerFilter = { companyId: ctx.companyId, dateFrom: q.dateFrom, dateTo: q.dateTo, sort: q.sort };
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

/** T-2731: net total of each of these customers in a range; one without sales is absent. */
export async function customerNetTotals(ctx: SalesReportCtx, q: { dateFrom: string; dateTo: string; customerIds: string[] }): Promise<Map<string, string>> {
  assertRegisterRange(q.dateFrom, q.dateTo);
  const rows = await repo.customerNetTotals(ctx.client, { companyId: ctx.companyId, dateFrom: q.dateFrom, dateTo: q.dateTo }, q.customerIds);
  return new Map(rows.map((r) => [r.customer_id, amount(r.net_total)]));
}

/** T-2731: invoice value before GST per state of supply, largest first. The rows add up to the sales register's total. */
export async function salesByState(ctx: SalesReportCtx, q: { dateFrom: string; dateTo: string }): Promise<{ stateCode: string; taxable: string }[]> {
  assertRegisterRange(q.dateFrom, q.dateTo);
  const rows = await repo.salesByPlaceOfSupply(ctx.client, { companyId: ctx.companyId, ...q });
  return rows.map((r) => ({ stateCode: r.state_code, taxable: amount(r.taxable) }));
}

export async function quotationRegister(ctx: SalesReportCtx, q: QuotationRegisterQuery): Promise<QuotationRegisterResponse> {
  assertRegisterRange(q.dateFrom, q.dateTo);
  const f: repo.QuotationFilter = { companyId: ctx.companyId, dateFrom: q.dateFrom, dateTo: q.dateTo, customerId: q.customerId, outcome: q.outcome };
  const [rows, totals] = await Promise.all([repo.listQuotations(ctx.client, f, paging(q.page, q.pageSize)), repo.quotationTotals(ctx.client, f)]);
  const conversions = await repo.listConversions(
    ctx.client,
    ctx.companyId,
    rows.map((r) => r.id),
  );
  const byQuotation = new Map<string, { type: repo.ConversionRecord['doc_type']; id: string; number: string }[]>();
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
export async function listInvoicesForAgeing(
  ctx: SalesReportCtx,
  args: { asOf: string; partyIds?: string[] | undefined },
): Promise<SettlementBase[]> {
  const out: SettlementBase[] = [];
  let after: string | null = null;
  for (;;) {
    const page = await repo.listInvoicesForAgeing(ctx.client, ctx.companyId, args.asOf, args.partyIds ?? null, after);
    for (const r of page) {
      out.push({
        id: r.id, number: r.number, date: r.date, dueDate: r.due_date, partyId: r.party_id, partyName: r.party_name,
        status: r.status, partyAmount: r.total, adjustments: r.adjustments,
      });
    }
    if (page.length < repo.AGEING_PAGE) return out;
    after = page[page.length - 1]!.id;
  }
}

/** T-6801: what each sales ledger took from each item, credit notes taken off. Read-only. */
export const salesByLedgerAndItem = (ctx: SalesReportCtx, q: { dateFrom: string; dateTo: string }) => repo.amountsByLedgerAndItem(ctx.client, { companyId: ctx.companyId, ...q });

/** T-6703: the credit notes that lowered each bill, day by day. */
export const creditNoteEvents = (ctx: SalesReportCtx, asOf: string) => repo.listCreditNoteEvents(ctx.client, ctx.companyId, asOf);
