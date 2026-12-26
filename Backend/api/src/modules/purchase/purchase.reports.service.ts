import type {
  ItemWisePurchasesQuery,
  ItemWisePurchasesResponse,
  PurchaseRegisterQuery,
  PurchaseRegisterResponse,
  PurchaseReturnsRegisterQuery,
  PurchaseReturnsRegisterResponse,
  ReportKey,
  ReportMeta,
  SettlementBase,
  SupplierSummaryQuery,
  SupplierSummaryResponse,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';

import * as repo from './purchase.reports.repository.js';
import { assertRegisterRange } from '../sales/sales.reports.service.js';

/**
 * T-1707 - the purchase registers' read service. The reports module calls only these four functions. Each is
 * company-filtered, reads POSTED documents only (T-1706 D1), and takes every total from SQL `SUM` over NUMERIC.
 * This service takes no permission decisions: the reports module does (T-1701 D3).
 */
export interface PurchaseReportCtx {
  client: PoolClient;
  companyId: string;
}

const amount = (v: string): string => new Decimal(v).toFixed(2);
const qty = (v: string): string => new Decimal(v).toFixed(4);
const paging = (page: number, pageSize: number): repo.Paging => ({ limit: pageSize, offset: (page - 1) * pageSize });

function envelope(total: number, page: number, pageSize: number): { page: number; pageSize: number; total: number; totalPages: number } {
  return { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

function metaOf(key: ReportKey, dateFrom: string, dateTo: string): ReportMeta {
  return { key, generatedAt: new Date().toISOString(), range: { from: dateFrom, to: dateTo }, currency: 'INR', warnings: [] };
}

const billSums = (r: Omit<repo.BillTotalsRecord, 'count'>) => ({
  taxable: amount(r.taxable),
  cgst: amount(r.cgst),
  sgst: amount(r.sgst),
  igst: amount(r.igst),
  cess: amount(r.cess),
  rcmTax: amount(r.rcm_tax),
  itc: amount(r.itc),
  costTax: amount(r.cost_tax),
  roundOff: amount(r.round_off),
  total: amount(r.total),
});

export async function purchaseRegister(ctx: PurchaseReportCtx, q: PurchaseRegisterQuery): Promise<PurchaseRegisterResponse> {
  assertRegisterRange(q.dateFrom, q.dateTo);
  const f: repo.BillFilter = {
    companyId: ctx.companyId,
    dateFrom: q.dateFrom,
    dateTo: q.dateTo,
    supplierId: q.supplierId,
    includeVoided: q.includeVoided,
    groupBy: q.groupBy,
  };
  const [rows, totals, groups] = await Promise.all([
    repo.listBills(ctx.client, f, paging(q.page, q.pageSize)),
    repo.billTotals(ctx.client, f),
    repo.billGroups(ctx.client, f),
  ]);
  return {
    data: rows.map((r) => ({
      id: r.id,
      number: r.number,
      date: r.date,
      supplierId: r.supplier_id,
      supplierName: r.supplier_name,
      supplierGstin: r.supplier_gstin,
      supplierBillNumber: r.supplier_bill_number,
      supplierBillDate: r.supplier_bill_date,
      taxRegime: r.tax_regime,
      reverseCharge: r.reverse_charge,
      ...billSums(r),
      status: r.status,
      voucherId: r.voucher_id,
    })),
    ...envelope(Number(totals.count), q.page, q.pageSize),
    totals: billSums(totals),
    groups: groups.map((g) => ({ key: g.key, label: g.label, totals: billSums(g) })),
    meta: metaOf('purchase_register', q.dateFrom, q.dateTo),
  };
}

export async function purchaseReturnsRegister(ctx: PurchaseReportCtx, q: PurchaseReturnsRegisterQuery): Promise<PurchaseReturnsRegisterResponse> {
  assertRegisterRange(q.dateFrom, q.dateTo);
  const f: repo.DebitNoteFilter = {
    companyId: ctx.companyId,
    dateFrom: q.dateFrom,
    dateTo: q.dateTo,
    supplierId: q.supplierId,
    kind: q.kind,
    includeVoided: q.includeVoided,
  };
  const [rows, totals] = await Promise.all([repo.listDebitNotes(ctx.client, f, paging(q.page, q.pageSize)), repo.debitNoteTotals(ctx.client, f)]);
  return {
    data: rows.map((r) => ({
      id: r.id,
      number: r.number,
      date: r.date,
      supplierId: r.supplier_id,
      supplierName: r.supplier_name,
      supplierGstin: r.supplier_gstin,
      kind: r.kind ?? 'return',
      originalBillId: r.original_bill_id,
      originalBillNumber: r.original_bill_number,
      reason: r.reason,
      taxable: amount(r.taxable),
      cgst: amount(r.cgst),
      sgst: amount(r.sgst),
      igst: amount(r.igst),
      cess: amount(r.cess),
      itcReversed: amount(r.itc_reversed),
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
      itcReversed: amount(totals.itc_reversed),
      total: amount(totals.total),
    },
    meta: metaOf('purchase_returns_register', q.dateFrom, q.dateTo),
  };
}

/** D3: average rate is net taxable over net quantity to 4 dp; null when the net quantity is zero. */
function averageRate(netTaxable: string, netQty: string): string | null {
  const q = new Decimal(netQty);
  return q.isZero() ? null : new Decimal(netTaxable).div(q).toFixed(4);
}

export async function itemWisePurchases(ctx: PurchaseReportCtx, q: ItemWisePurchasesQuery): Promise<ItemWisePurchasesResponse> {
  assertRegisterRange(q.dateFrom, q.dateTo);
  const f: repo.ItemFilter = { companyId: ctx.companyId, dateFrom: q.dateFrom, dateTo: q.dateTo, supplierId: q.supplierId, sort: q.sort };
  const [rows, totals] = await Promise.all([repo.listItems(ctx.client, f, paging(q.page, q.pageSize)), repo.itemTotals(ctx.client, f)]);
  return {
    data: rows.map((r) => ({
      itemId: r.item_id,
      itemName: r.item_name,
      hsnCode: r.hsn_code,
      unit: r.unit,
      purchaseQty: qty(r.purchase_qty),
      purchaseTaxable: amount(r.purchase_taxable),
      returnQty: qty(r.return_qty),
      returnTaxable: amount(r.return_taxable),
      netQty: qty(r.net_qty),
      netTaxable: amount(r.net_taxable),
      tax: amount(r.tax),
      billCount: Number(r.bill_count),
      averageRate: averageRate(r.net_taxable, r.net_qty),
    })),
    ...envelope(Number(totals.count), q.page, q.pageSize),
    totals: {
      purchaseQty: qty(totals.purchase_qty),
      purchaseTaxable: amount(totals.purchase_taxable),
      returnQty: qty(totals.return_qty),
      returnTaxable: amount(totals.return_taxable),
      netQty: qty(totals.net_qty),
      netTaxable: amount(totals.net_taxable),
      tax: amount(totals.tax),
    },
    meta: metaOf('item_wise_purchases', q.dateFrom, q.dateTo),
  };
}

export async function supplierSummary(ctx: PurchaseReportCtx, q: SupplierSummaryQuery): Promise<SupplierSummaryResponse> {
  assertRegisterRange(q.dateFrom, q.dateTo);
  const f: repo.SupplierFilter = { companyId: ctx.companyId, dateFrom: q.dateFrom, dateTo: q.dateTo, sort: q.sort };
  const [rows, totals] = await Promise.all([repo.listSuppliers(ctx.client, f, paging(q.page, q.pageSize)), repo.supplierTotals(ctx.client, f)]);
  return {
    data: rows.map((r) => ({
      supplierId: r.supplier_id,
      name: r.name,
      gstin: r.gstin,
      billCount: Number(r.bill_count),
      taxable: amount(r.taxable),
      tax: amount(r.tax),
      itc: amount(r.itc),
      total: amount(r.total),
      returnsTotal: amount(r.returns_total),
      netTotal: amount(r.net_total),
    })),
    ...envelope(Number(totals.count), q.page, q.pageSize),
    totals: {
      billCount: Number(totals.bill_count),
      taxable: amount(totals.taxable),
      tax: amount(totals.tax),
      itc: amount(totals.itc),
      total: amount(totals.total),
      returnsTotal: amount(totals.returns_total),
      netTotal: amount(totals.net_total),
    },
    meta: metaOf('supplier_summary', q.dateFrom, q.dateTo),
  };
}

/** T-1710 D2: the bills that may be open as at `asOf`, with debit notes dated on or before it; keyset pages of 5,000, uncapped. */
export async function listBillsForAgeing(
  ctx: PurchaseReportCtx,
  args: { asOf: string; partyIds?: string[] | undefined },
): Promise<SettlementBase[]> {
  const out: SettlementBase[] = [];
  let after: string | null = null;
  for (;;) {
    const page = await repo.listBillsForAgeing(ctx.client, ctx.companyId, args.asOf, args.partyIds ?? null, after);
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

/** T-6801: what each purchase ledger spent on each item, debit notes taken off. Read-only. */
export const purchasesByLedgerAndItem = (ctx: PurchaseReportCtx, q: { dateFrom: string; dateTo: string }) => repo.amountsByLedgerAndItem(ctx.client, { companyId: ctx.companyId, ...q });

/** T-6703: the debit notes that lowered each bill, day by day. */
export const debitNoteEvents = (ctx: PurchaseReportCtx, asOf: string) => repo.listDebitNoteEvents(ctx.client, ctx.companyId, asOf);
