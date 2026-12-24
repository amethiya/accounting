import { z } from 'zod';

import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * Number series settings (T-0902). Format is fixed at `{PREFIX}/{FY}/{SEQ}`
 * (Q-NUM-01 A); only the prefix, the zero-padding and, per financial year, the
 * start number are editable.
 */

/** Q-GST-12 A: a GST document number may not exceed 16 characters. */
export const GST_DOCUMENT_NUMBER_MAX = 16;

export interface SeriesKeyDef {
  key: string;
  labelKey: string;
  module: string;
  gstDocument: boolean;
  defaultPrefix: string;
  defaultPadWidth: number;
}

/**
 * The one list of configurable series (D3). v1 is T-0801's four voucher series;
 * M5/M6/M7/M14 add theirs (with `gstDocument: true` where the document is a GST
 * document) in their own tickets.
 */
export const SERIES_KEYS = [
  { key: 'voucher.journal', labelKey: 'settings:numberSeries.series.voucher_journal', module: 'accounting', gstDocument: false, defaultPrefix: 'JV', defaultPadWidth: 5 },
  { key: 'voucher.payment', labelKey: 'settings:numberSeries.series.voucher_payment', module: 'accounting', gstDocument: false, defaultPrefix: 'PV', defaultPadWidth: 5 },
  { key: 'voucher.receipt', labelKey: 'settings:numberSeries.series.voucher_receipt', module: 'accounting', gstDocument: false, defaultPrefix: 'RV', defaultPadWidth: 5 },
  { key: 'voucher.contra', labelKey: 'settings:numberSeries.series.voucher_contra', module: 'accounting', gstDocument: false, defaultPrefix: 'CV', defaultPadWidth: 5 },
  { key: 'inventory.stock_transfer', labelKey: 'settings:numberSeries.series.inventory_stock_transfer', module: 'inventory', gstDocument: false, defaultPrefix: 'ST', defaultPadWidth: 5 },
  { key: 'inventory.stock_adjustment', labelKey: 'settings:numberSeries.series.inventory_stock_adjustment', module: 'inventory', gstDocument: false, defaultPrefix: 'SA', defaultPadWidth: 5 },
  { key: 'sales.invoice', labelKey: 'settings:numberSeries.series.sales_invoice', module: 'sales', gstDocument: true, defaultPrefix: 'INV', defaultPadWidth: 5 },
  { key: 'sales.credit_note', labelKey: 'settings:numberSeries.series.sales_credit_note', module: 'sales', gstDocument: true, defaultPrefix: 'CN', defaultPadWidth: 5 },
  { key: 'sales.delivery_challan', labelKey: 'settings:numberSeries.series.sales_delivery_challan', module: 'sales', gstDocument: true, defaultPrefix: 'DC', defaultPadWidth: 5 },
  { key: 'sales.quotation', labelKey: 'settings:numberSeries.series.sales_quotation', module: 'sales', gstDocument: false, defaultPrefix: 'QT', defaultPadWidth: 5 },
  { key: 'sales.proforma_invoice', labelKey: 'settings:numberSeries.series.sales_proforma_invoice', module: 'sales', gstDocument: false, defaultPrefix: 'PI', defaultPadWidth: 5 },
  { key: 'sales.sales_order', labelKey: 'settings:numberSeries.series.sales_sales_order', module: 'sales', gstDocument: false, defaultPrefix: 'SO', defaultPadWidth: 5 },
  { key: 'purchase.order', labelKey: 'settings:numberSeries.series.purchase_order', module: 'purchase', gstDocument: false, defaultPrefix: 'PO', defaultPadWidth: 5 },
  { key: 'purchase.bill', labelKey: 'settings:numberSeries.series.purchase_bill', module: 'purchase', gstDocument: false, defaultPrefix: 'PB', defaultPadWidth: 5 },
  { key: 'purchase.debit_note', labelKey: 'settings:numberSeries.series.purchase_debit_note', module: 'purchase', gstDocument: false, defaultPrefix: 'DN', defaultPadWidth: 5 },
  { key: 'expenses.expense', labelKey: 'settings:numberSeries.series.expenses_expense', module: 'expenses', gstDocument: false, defaultPrefix: 'EXP', defaultPadWidth: 5 },
] as const satisfies readonly SeriesKeyDef[];

export type SeriesKey = (typeof SERIES_KEYS)[number]['key'];

export const SERIES_PREFIX_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{0,9}$/;

export const seriesPrefix = z.string().trim().regex(SERIES_PREFIX_PATTERN, VALIDATION_CODES.FORMAT_INVALID);
export const seriesPadWidth = z.number().int().min(1, VALIDATION_CODES.TOO_SMALL).max(10, VALIDATION_CODES.TOO_LARGE);
/** A counter, not money: digits on the wire (bigint), 1..999999999. */
export const seriesStartValue = z
  .string()
  .regex(/^[1-9][0-9]{0,8}$/, VALIDATION_CODES.DIGITS_ONLY);

export const setTemplateBody = z.object({ prefix: seriesPrefix, padWidth: seriesPadWidth }).strict();
export type SetTemplateBody = z.infer<typeof setTemplateBody>;

export const setYearSeriesBody = z.object({ prefix: seriesPrefix, padWidth: seriesPadWidth, startValue: seriesStartValue }).strict();
export type SetYearSeriesBody = z.infer<typeof setYearSeriesBody>;

export const templateParams = z.object({ seriesKey: z.string().min(1).max(64) });
export const yearSeriesParams = z.object({ financialYearId: z.string().uuid(), seriesKey: z.string().min(1).max(64) });

export const numberSeriesTemplateView = z.object({
  seriesKey: z.string(),
  labelKey: z.string(),
  prefix: z.string(),
  padWidth: z.number().int(),
  isDefault: z.boolean(),
  gstDocument: z.boolean(),
  maxLength: z.number().int().nullable(),
});

export const numberSeriesYearRowView = z.object({
  seriesKey: z.string(),
  exists: z.boolean(),
  prefix: z.string(),
  padWidth: z.number().int(),
  startValue: z.string(),
  nextValue: z.string(),
  issuedCount: z.string(),
  lastNumber: z.string().nullable(),
  nextNumber: z.string(),
  editable: z.boolean(),
});

export const numberSeriesYearView = z.object({
  financialYear: z.object({ id: z.string().uuid(), label: z.string(), token: z.string(), status: z.enum(['open', 'closed']) }),
  series: z.array(numberSeriesYearRowView),
});

export const numberSeriesSettingsView = z.object({
  templates: z.array(numberSeriesTemplateView),
  years: z.array(numberSeriesYearView),
});
export type NumberSeriesSettingsView = z.infer<typeof numberSeriesSettingsView>;
