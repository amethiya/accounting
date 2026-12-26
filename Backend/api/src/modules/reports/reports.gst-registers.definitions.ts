import {
  gstPaymentRegisterQuery,
  itcRegisterQuery,
  rcmRegisterQuery,
  type ItcRegisterRow,
  type RcmRegisterRow,
  type ReportTable,
  type ReportTableColumn,
} from '@books/shared';

import { defineReport, registerReport } from './reports.registry.js';
import { assertExportSize, moneyOrBlank } from './reports.table.js';
import type { ReportCtx } from './reports.types.js';
import * as registers from '../gst/gst.registers.service.js';
import { assertRegisterRange } from '../sales/sales.reports.service.js';

/** T-6705 - reverse charge, input credit and GST payment registers. */
const acct = (ctx: ReportCtx) => ({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor });
const text = (key: string): ReportTableColumn => ({ key, labelKey: `col.${key}`, kind: 'text' });
const money = (key: string): ReportTableColumn => ({ key, labelKey: `col.${key}`, kind: 'signed_money' });

const DOCUMENT_COLUMNS: ReportTableColumn[] = [
  { key: 'date', labelKey: 'col.date', kind: 'date' },
  text('number'),
  { key: 'kind', labelKey: 'col.type', kind: 'text' },
  text('supplier'),
  text('gstin'),
  text('supplierBillNumber'),
  ...['taxable', 'igst', 'cgst', 'sgst', 'cess', 'totalTax'].map(money),
];
const documentCells = (r: RcmRegisterRow | ItcRegisterRow) => ({
  date: r.date,
  number: r.number,
  kind: { labelKey: `inward.${r.documentType}` },
  supplier: r.supplierName,
  gstin: r.supplierGstin,
  supplierBillNumber: r.supplierBillNumber,
  taxable: r.taxable,
  igst: moneyOrBlank(r.igst),
  cgst: moneyOrBlank(r.cgst),
  sgst: moneyOrBlank(r.sgst),
  cess: moneyOrBlank(r.cess),
  totalTax: r.tax,
});

registerReport(
  defineReport({
    key: 'rcm_register',
    params: rcmRegisterQuery,
    run: async (ctx, params, _caller, opts) => {
      assertRegisterRange(params.dateFrom, params.dateTo);
      const data = await registers.rcmRegister(acct(ctx), params);
      if (opts?.export) assertExportSize(data.rows.length);
      return data;
    },
    toTable: async (_ctx, data, params): Promise<ReportTable> => ({
      titleKey: 'title.rcm_register',
      subtitle: { range: { from: params.dateFrom, to: params.dateTo }, filters: [] },
      orientation: 'landscape',
      columns: [...DOCUMENT_COLUMNS, money('creditTaken')],
      rows: [
        ...data.rows.map((r) => ({ kind: 'data' as const, depth: 0, cells: { ...documentCells(r), creditTaken: moneyOrBlank(r.credit) } })),
        { kind: 'total', depth: 0, cells: { date: { labelKey: 'row.total' }, ...data.totals, totalTax: data.totals.tax, creditTaken: data.totals.credit } },
      ],
      footnoteKeys: ['footnote.rcmRegister'],
    }),
  }),
);

registerReport(
  defineReport({
    key: 'itc_register',
    params: itcRegisterQuery,
    run: async (ctx, params, _caller, opts) => {
      assertRegisterRange(params.dateFrom, params.dateTo);
      const data = await registers.itcRegister(acct(ctx), params);
      if (opts?.export) assertExportSize(data.rows.length);
      return data;
    },
    toTable: async (_ctx, data, params): Promise<ReportTable> => ({
      titleKey: 'title.itc_register',
      subtitle: {
        range: { from: params.dateFrom, to: params.dateTo },
        filters: params.credit ? [{ labelKey: 'filter.credit', valueKey: `credit.${params.credit}` }] : [],
      },
      orientation: 'landscape',
      columns: [...DOCUMENT_COLUMNS, money('creditTaken'), money('creditBlocked'), money('creditReversed')],
      rows: [
        ...data.rows.map((r) => ({
          kind: 'data' as const,
          depth: 0,
          cells: { ...documentCells(r), creditTaken: moneyOrBlank(r.taken), creditBlocked: moneyOrBlank(r.blocked), creditReversed: moneyOrBlank(r.reversed) },
        })),
        {
          kind: 'total',
          depth: 0,
          cells: { date: { labelKey: 'row.total' }, ...data.totals, totalTax: data.totals.tax, creditTaken: data.totals.taken, creditBlocked: data.totals.blocked, creditReversed: data.totals.reversed },
        },
      ],
      footnoteKeys: ['footnote.itcRegister'],
    }),
  }),
);

registerReport(
  defineReport({
    key: 'gst_payment_register',
    params: gstPaymentRegisterQuery,
    run: async (ctx, params) => {
      assertRegisterRange(params.dateFrom, params.dateTo);
      return registers.gstPaymentRegister(acct(ctx), params);
    },
    toTable: async (_ctx, data, params): Promise<ReportTable> => ({
      titleKey: 'title.gst_payment_register',
      subtitle: { range: { from: params.dateFrom, to: params.dateTo }, filters: [] },
      orientation: 'landscape',
      columns: [
        { key: 'date', labelKey: 'col.date', kind: 'date' },
        text('number'),
        { key: 'kind', labelKey: 'col.type', kind: 'text' },
        text('challanRef'),
        text('narration'),
        money('creditUsed'),
        money('taxDue'),
        money('taxPaid'),
        money('stillToPay'),
      ],
      rows: [
        { kind: 'subtotal', depth: 0, cells: { date: { labelKey: 'row.opening' }, stillToPay: data.opening } },
        ...data.rows.map((r) => ({
          kind: 'data' as const,
          depth: 0,
          cells: {
            date: r.date,
            number: r.number,
            kind: { labelKey: `gstPayment.${r.kind}` },
            challanRef: r.reference,
            narration: r.narration,
            creditUsed: moneyOrBlank(r.creditUsed),
            taxDue: moneyOrBlank(r.due),
            taxPaid: moneyOrBlank(r.paid),
            stillToPay: r.balance,
          },
        })),
        { kind: 'total', depth: 0, cells: { date: { labelKey: 'row.total' }, creditUsed: data.totals.creditUsed, taxDue: data.totals.due, taxPaid: data.totals.paid, stillToPay: data.closing } },
      ],
      footnoteKeys: ['footnote.gstPaymentRegister'],
    }),
  }),
);
