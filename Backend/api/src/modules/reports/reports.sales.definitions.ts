import {
  EXPORT_ROW_LIMIT,
  agentSalesQuery,
  agentSummaryQuery,
  customerSummaryQuery,
  itemWiseSalesQuery,
  quotationRegisterQuery,
  salesRegisterQuery,
  salesReturnsRegisterQuery,
  type ReportCell,
  type ReportTable,
  type ReportTableFilter,
  type ReportTableRow,
} from '@books/shared';

import { defineReport, registerReport } from './reports.registry.js';
import { moneyOrBlank } from './reports.table.js';
import type { ReportCtx } from './reports.types.js';
import { AppError } from '../../common/errors.js';
import * as mastersService from '../masters/masters.service.js';
import * as agentReports from '../sales/sales.agents.reports.js';
import * as salesReports from '../sales/sales.reports.service.js';

/**
 * T-1706 - the five sales registers. `run` only calls the sales module's read service (the same functions the
 * JSON routes use); with `{ export: true }` it asks for one page of the export limit plus one and refuses a
 * larger report. `toTable` lays the typed data out as the neutral table; every total and subtotal row uses the
 * service's own SQL totals, never a re-sum, so the file matches the JSON to the paisa.
 */
const sales = (ctx: ReportCtx) => ({ client: ctx.client, companyId: ctx.companyId });
const EXPORT_PAGE = { page: 1, pageSize: EXPORT_ROW_LIMIT + 1 };

function guardTotal(total: number): void {
  if (total > EXPORT_ROW_LIMIT) throw new AppError('REPORTS_EXPORT_TOO_LARGE', { rows: total, limit: EXPORT_ROW_LIMIT });
}

const label = (labelKey: string): ReportCell => ({ labelKey });
const yes = (labelKey: string): ReportTableFilter => ({ labelKey, valueKey: 'value.yes' });

async function customerFilter(ctx: ReportCtx, customerId: string | undefined): Promise<ReportTableFilter[]> {
  if (!customerId) return [];
  const name = await mastersService.getParty(ctx.client, ctx.companyId, customerId).then(
    (p) => p.name,
    () => customerId,
  );
  return [{ labelKey: 'filter.customer', value: name }];
}

const statusCell = (status: string): ReportCell => (status === 'voided' ? label('status.voided') : null);

// ------------------------------------------------------------ sales register

registerReport(
  defineReport({
    key: 'sales_register',
    params: salesRegisterQuery,
    run: async (ctx, params, _caller, opts) => {
      if (!opts?.export) return salesReports.salesRegister(sales(ctx), params);
      const data = await salesReports.salesRegister(sales(ctx), { ...params, ...EXPORT_PAGE });
      guardTotal(data.total);
      return data;
    },
    toTable: async (ctx, data, params): Promise<ReportTable> => {
      const columns: ReportTable['columns'] = [
        { key: 'date', labelKey: 'col.date', kind: 'date' },
        { key: 'number', labelKey: 'col.invoiceNumber', kind: 'text' },
        { key: 'customer', labelKey: 'col.customer', kind: 'text' },
        { key: 'gstin', labelKey: 'col.gstin', kind: 'text' },
        { key: 'taxable', labelKey: 'col.taxable', kind: 'money' },
        { key: 'cgst', labelKey: 'col.cgst', kind: 'money' },
        { key: 'sgst', labelKey: 'col.sgst', kind: 'money' },
        { key: 'igst', labelKey: 'col.igst', kind: 'money' },
        { key: 'cess', labelKey: 'col.cess', kind: 'money' },
        { key: 'roundOff', labelKey: 'col.roundOff', kind: 'signed_money' },
        { key: 'tcs', labelKey: 'col.tcs', kind: 'money' },
        { key: 'total', labelKey: 'col.total', kind: 'money' },
        ...(params.includeVoided ? [{ key: 'status', labelKey: 'col.status', kind: 'text' as const }] : []),
      ];
      const groupOf = (r: { date: string; customerId: string }): string => (params.groupBy === 'month' ? r.date.slice(0, 7) : r.customerId);
      const groups = new Map(data.groups.map((g) => [g.key, g]));
      const rows: ReportTableRow[] = [];
      let current: string | null = null;
      const closeGroup = (): void => {
        const g = current === null ? undefined : groups.get(current);
        if (g) rows.push({ kind: 'subtotal', depth: 1, cells: { customer: label('row.subtotal'), ...g.totals } });
      };
      for (const r of data.data) {
        if (params.groupBy !== 'none') {
          const key = groupOf(r);
          if (key !== current) {
            closeGroup();
            current = key;
            rows.push({ kind: 'group', depth: 0, cells: { customer: groups.get(key)?.label ?? key } });
          }
        }
        rows.push({
          kind: 'data',
          depth: params.groupBy === 'none' ? 0 : 1,
          cells: {
            date: r.date,
            number: r.number,
            customer: r.customerName,
            gstin: r.customerGstin,
            taxable: r.taxable,
            cgst: moneyOrBlank(r.cgst),
            sgst: moneyOrBlank(r.sgst),
            igst: moneyOrBlank(r.igst),
            cess: moneyOrBlank(r.cess),
            roundOff: moneyOrBlank(r.roundOff),
            tcs: moneyOrBlank(r.tcs),
            total: r.total,
            ...(params.includeVoided ? { status: statusCell(r.status) } : {}),
          },
        });
      }
      closeGroup();
      rows.push({ kind: 'total', depth: 0, cells: { customer: label('row.total'), ...data.totals } });
      return {
        titleKey: 'title.sales_register',
        subtitle: {
          range: { from: params.dateFrom, to: params.dateTo },
          filters: [
            ...(await customerFilter(ctx, params.customerId)),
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
  }),
);

// ---------------------------------------------------- sales returns register

registerReport(
  defineReport({
    key: 'sales_returns_register',
    params: salesReturnsRegisterQuery,
    run: async (ctx, params, _caller, opts) => {
      if (!opts?.export) return salesReports.salesReturnsRegister(sales(ctx), params);
      const data = await salesReports.salesReturnsRegister(sales(ctx), { ...params, ...EXPORT_PAGE });
      guardTotal(data.total);
      return data;
    },
    toTable: async (ctx, data, params): Promise<ReportTable> => {
      const columns: ReportTable['columns'] = [
        { key: 'date', labelKey: 'col.date', kind: 'date' },
        { key: 'number', labelKey: 'col.creditNoteNumber', kind: 'text' },
        { key: 'customer', labelKey: 'col.customer', kind: 'text' },
        { key: 'gstin', labelKey: 'col.gstin', kind: 'text' },
        { key: 'kind', labelKey: 'col.creditNoteKind', kind: 'text' },
        { key: 'original', labelKey: 'col.originalInvoice', kind: 'text' },
        { key: 'reason', labelKey: 'col.reason', kind: 'text' },
        { key: 'taxable', labelKey: 'col.taxable', kind: 'money' },
        { key: 'cgst', labelKey: 'col.cgst', kind: 'money' },
        { key: 'sgst', labelKey: 'col.sgst', kind: 'money' },
        { key: 'igst', labelKey: 'col.igst', kind: 'money' },
        { key: 'cess', labelKey: 'col.cess', kind: 'money' },
        { key: 'total', labelKey: 'col.total', kind: 'money' },
        ...(params.includeVoided ? [{ key: 'status', labelKey: 'col.status', kind: 'text' as const }] : []),
      ];
      const rows: ReportTableRow[] = data.data.map(
        (r): ReportTableRow => ({
          kind: 'data',
          depth: 0,
          cells: {
            date: r.date,
            number: r.number,
            customer: r.customerName,
            gstin: r.customerGstin,
            kind: label(`creditNoteKind.${r.kind}`),
            original: r.originalInvoiceNumber,
            reason: r.reason,
            taxable: r.taxable,
            cgst: moneyOrBlank(r.cgst),
            sgst: moneyOrBlank(r.sgst),
            igst: moneyOrBlank(r.igst),
            cess: moneyOrBlank(r.cess),
            total: r.total,
            ...(params.includeVoided ? { status: statusCell(r.status) } : {}),
          },
        }),
      );
      rows.push({ kind: 'total', depth: 0, cells: { customer: label('row.total'), ...data.totals } });
      return {
        titleKey: 'title.sales_returns_register',
        subtitle: {
          range: { from: params.dateFrom, to: params.dateTo },
          filters: [
            ...(await customerFilter(ctx, params.customerId)),
            ...(params.kind ? [{ labelKey: 'filter.kind', valueKey: `creditNoteKind.${params.kind}` }] : []),
            ...(params.includeVoided ? [yes('filter.includeVoidedDocs')] : []),
          ],
        },
        orientation: 'landscape',
        columns,
        rows,
        footnoteKeys: params.includeVoided ? ['footnote.voidedDocsExcluded'] : [],
      };
    },
  }),
);

// ------------------------------------------------------------ item-wise sales

registerReport(
  defineReport({
    key: 'item_wise_sales',
    params: itemWiseSalesQuery,
    run: async (ctx, params, _caller, opts) => {
      if (!opts?.export) return salesReports.itemWiseSales(sales(ctx), params);
      const data = await salesReports.itemWiseSales(sales(ctx), { ...params, ...EXPORT_PAGE });
      guardTotal(data.total);
      return data;
    },
    toTable: async (ctx, data, params): Promise<ReportTable> => {
      const rows: ReportTableRow[] = data.data.map(
        (r): ReportTableRow => ({
          kind: 'data',
          depth: 0,
          cells: {
            item: r.itemName,
            hsn: r.hsnCode,
            unit: r.unit,
            salesQty: r.salesQty,
            salesTaxable: r.salesTaxable,
            returnQty: r.returnQty,
            returnTaxable: r.returnTaxable,
            netQty: r.netQty,
            netTaxable: r.netTaxable,
            tax: r.tax,
            invoices: String(r.invoiceCount),
          },
        }),
      );
      rows.push({ kind: 'total', depth: 0, cells: { item: label('row.total'), ...data.totals } });
      return {
        titleKey: 'title.item_wise_sales',
        subtitle: { range: { from: params.dateFrom, to: params.dateTo }, filters: await customerFilter(ctx, params.customerId) },
        orientation: 'landscape',
        columns: [
          { key: 'item', labelKey: 'col.item', kind: 'text' },
          { key: 'hsn', labelKey: 'col.hsn', kind: 'text' },
          { key: 'unit', labelKey: 'col.unit', kind: 'text' },
          { key: 'salesQty', labelKey: 'col.salesQty', kind: 'quantity' },
          { key: 'salesTaxable', labelKey: 'col.salesTaxable', kind: 'money' },
          { key: 'returnQty', labelKey: 'col.returnQty', kind: 'quantity' },
          { key: 'returnTaxable', labelKey: 'col.returnTaxable', kind: 'money' },
          { key: 'netQty', labelKey: 'col.netQty', kind: 'quantity' },
          { key: 'netTaxable', labelKey: 'col.netTaxable', kind: 'money' },
          { key: 'tax', labelKey: 'col.netTax', kind: 'money' },
          { key: 'invoices', labelKey: 'col.invoices', kind: 'count' },
        ],
        rows,
        footnoteKeys: ['footnote.itemWiseReturns'],
      };
    },
  }),
);

// ---------------------------------------------------------- customer summary

registerReport(
  defineReport({
    key: 'customer_summary',
    params: customerSummaryQuery,
    run: async (ctx, params, _caller, opts) => {
      if (!opts?.export) return salesReports.customerSummary(sales(ctx), params);
      const data = await salesReports.customerSummary(sales(ctx), { ...params, ...EXPORT_PAGE });
      guardTotal(data.total);
      return data;
    },
    toTable: async (_ctx, data, params): Promise<ReportTable> => {
      const rows: ReportTableRow[] = data.data.map(
        (r): ReportTableRow => ({
          kind: 'data',
          depth: 0,
          cells: {
            customer: r.name,
            gstin: r.gstin,
            invoices: String(r.invoiceCount),
            taxable: r.taxable,
            tax: r.tax,
            total: r.total,
            returns: moneyOrBlank(r.returnsTotal),
            net: r.netTotal,
          },
        }),
      );
      rows.push({
        kind: 'total',
        depth: 0,
        cells: {
          customer: label('row.total'),
          invoices: String(data.totals.invoiceCount),
          taxable: data.totals.taxable,
          tax: data.totals.tax,
          total: data.totals.total,
          returns: data.totals.returnsTotal,
          net: data.totals.netTotal,
        },
      });
      return {
        titleKey: 'title.customer_summary',
        subtitle: { range: { from: params.dateFrom, to: params.dateTo }, filters: [] },
        orientation: 'portrait',
        columns: [
          { key: 'customer', labelKey: 'col.customer', kind: 'text' },
          { key: 'gstin', labelKey: 'col.gstin', kind: 'text' },
          { key: 'invoices', labelKey: 'col.invoices', kind: 'count' },
          { key: 'taxable', labelKey: 'col.taxable', kind: 'money' },
          { key: 'tax', labelKey: 'col.tax', kind: 'money' },
          { key: 'total', labelKey: 'col.invoiceTotal', kind: 'money' },
          { key: 'returns', labelKey: 'col.returns', kind: 'money' },
          { key: 'net', labelKey: 'col.netTotal', kind: 'money' },
        ],
        rows,
        footnoteKeys: [],
      };
    },
  }),
);

// ------------------------------------------------------- quotation register

registerReport(
  defineReport({
    key: 'quotation_register',
    params: quotationRegisterQuery,
    run: async (ctx, params, _caller, opts) => {
      if (!opts?.export) return salesReports.quotationRegister(sales(ctx), params);
      const data = await salesReports.quotationRegister(sales(ctx), { ...params, ...EXPORT_PAGE });
      guardTotal(data.total);
      return data;
    },
    toTable: async (ctx, data, params): Promise<ReportTable> => {
      const rows: ReportTableRow[] = data.data.map(
        (r): ReportTableRow => ({
          kind: 'data',
          depth: 0,
          cells: {
            date: r.date,
            number: r.number,
            customer: r.customerName,
            validUntil: r.validUntil,
            outcome: label(`outcome.${r.outcome}`),
            expired: r.expired ? label('value.expired') : null,
            convertedTo: r.convertedTo.map((c) => c.number).join(', ') || null,
            total: r.total,
          },
        }),
      );
      rows.push({ kind: 'total', depth: 0, cells: { customer: label('row.total'), total: data.totals.total } });
      return {
        titleKey: 'title.quotation_register',
        subtitle: {
          range: { from: params.dateFrom, to: params.dateTo },
          filters: [
            ...(await customerFilter(ctx, params.customerId)),
            ...(params.outcome ? [{ labelKey: 'filter.outcome', valueKey: `outcome.${params.outcome}` }] : []),
          ],
        },
        orientation: 'landscape',
        columns: [
          { key: 'date', labelKey: 'col.date', kind: 'date' },
          { key: 'number', labelKey: 'col.quotationNumber', kind: 'text' },
          { key: 'customer', labelKey: 'col.customer', kind: 'text' },
          { key: 'validUntil', labelKey: 'col.validUntil', kind: 'date' },
          { key: 'outcome', labelKey: 'col.outcome', kind: 'text' },
          { key: 'expired', labelKey: 'col.validity', kind: 'text' },
          { key: 'convertedTo', labelKey: 'col.convertedTo', kind: 'text' },
          { key: 'total', labelKey: 'col.total', kind: 'money' },
        ],
        rows,
        footnoteKeys: [],
      };
    },
  }),
);

// ------------------------------------------------------------------ agents

registerReport(
  defineReport({
    key: 'agent_summary',
    params: agentSummaryQuery,
    run: async (ctx, params, _caller, opts) => {
      if (!opts?.export) return agentReports.agentSummary(sales(ctx), params);
      const data = await agentReports.agentSummary(sales(ctx), { ...params, ...EXPORT_PAGE });
      guardTotal(data.total);
      return data;
    },
    toTable: async (_ctx, data, params): Promise<ReportTable> => {
      const cellsOf = (agent: ReportCell, f: (typeof data)['totals']): ReportTableRow['cells'] => ({
        agent,
        invoices: String(f.invoiceCount),
        sales: f.sales,
        returns: moneyOrBlank(f.returns),
        net: f.netSales,
        commission: f.commission,
      });
      return {
        titleKey: 'title.agent_summary',
        subtitle: { range: { from: params.dateFrom, to: params.dateTo }, filters: [] },
        orientation: 'portrait',
        columns: [
          { key: 'agent', labelKey: 'col.agent', kind: 'text' },
          { key: 'invoices', labelKey: 'col.invoices', kind: 'count' },
          { key: 'sales', labelKey: 'col.salesTaxable', kind: 'money' },
          { key: 'returns', labelKey: 'col.returnTaxable', kind: 'money' },
          { key: 'net', labelKey: 'col.netTaxable', kind: 'signed_money' },
          { key: 'commission', labelKey: 'col.commission', kind: 'signed_money' },
        ],
        rows: [
          ...data.data.map((r): ReportTableRow => ({ kind: 'data', depth: 0, cells: cellsOf(r.name ?? label('value.noAgent'), r) })),
          { kind: 'total', depth: 0, cells: cellsOf(label('row.total'), data.totals) },
        ],
        footnoteKeys: ['footnote.agentCommission'],
      };
    },
  }),
);

registerReport(
  defineReport({
    key: 'agent_sales',
    params: agentSalesQuery,
    run: async (ctx, params, _caller, opts) => {
      if (!opts?.export) return agentReports.agentSales(sales(ctx), params);
      const data = await agentReports.agentSales(sales(ctx), { ...params, ...EXPORT_PAGE });
      guardTotal(data.total);
      return data;
    },
    toTable: async (_ctx, data, params): Promise<ReportTable> => ({
      titleKey: 'title.agent_sales',
      subtitle: {
        range: { from: params.dateFrom, to: params.dateTo },
        filters: params.agentId && data.data[0] ? [{ labelKey: 'col.agent', value: data.data[0].agentName }] : [],
      },
      orientation: 'landscape',
      columns: [
        { key: 'date', labelKey: 'col.date', kind: 'date' },
        { key: 'type', labelKey: 'col.type', kind: 'text' },
        { key: 'number', labelKey: 'col.number', kind: 'text' },
        { key: 'customer', labelKey: 'col.customer', kind: 'text' },
        { key: 'agent', labelKey: 'col.agent', kind: 'text' },
        { key: 'taxable', labelKey: 'col.taxable', kind: 'signed_money' },
        { key: 'percent', labelKey: 'col.commissionPercent', kind: 'text' },
        { key: 'commission', labelKey: 'col.commission', kind: 'signed_money' },
      ],
      rows: [
        ...data.data.map(
          (r): ReportTableRow => ({
            kind: 'data',
            depth: 0,
            cells: {
              date: r.date,
              type: label(`agentBill.${r.docType}`),
              number: r.number,
              customer: r.customerName,
              agent: r.agentName,
              taxable: r.taxable,
              percent: `${r.commissionPercent}%`,
              commission: r.commission,
            },
          }),
        ),
        { kind: 'total', depth: 0, cells: { customer: label('row.total'), taxable: data.totals.taxable, commission: data.totals.commission } },
      ],
      footnoteKeys: ['footnote.agentCommission'],
    }),
  }),
);
