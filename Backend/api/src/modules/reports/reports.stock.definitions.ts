import {
  EXPORT_ROW_LIMIT,
  itemLedgerQuery,
  lowStockQuery,
  stockByGodownQuery,
  stockSpeedQuery,
  stockSummaryQuery,
  stockValuationQuery,
  type ReportTable,
  type ReportTableColumn,
  type ReportTableRow,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import { z } from 'zod';

import { defineReport, registerReport } from './reports.registry.js';
import type { ReportCtx } from './reports.types.js';
import { AppError } from '../../common/errors.js';
import { canSeeCost } from '../../common/value-visibility.js';
import * as stock from '../inventory/inventory.stock.service.js';
import * as mastersService from '../masters/masters.service.js';

/**
 * T-1708 - the five stock reports. `stock_summary`, `godown_stock` and `stock_movement` call the M14 read
 * services unchanged (D1) with `valuesVisible = canSeeCost(caller)`; value columns are left OUT of the table
 * (not blank) when the caller cannot see cost. `stock_valuation` and `low_stock` call the two T-1708 reads.
 * Every total row uses the service's own totals or a sum of the service's rows, never a recomputation from
 * the database, so a file matches the JSON to the paisa.
 */
const inv = (ctx: ReportCtx) => ({ client: ctx.client, companyId: ctx.companyId, actor: ctx.actor });

/** Export paging off: one page as large as the export limit plus one; a larger report is refused with the real count. */
const EXPORT_PAGE = { page: 1, pageSize: EXPORT_ROW_LIMIT + 1 };

function guardTotal(total: number): void {
  if (total > EXPORT_ROW_LIMIT) throw new AppError('REPORTS_EXPORT_TOO_LARGE', { rows: total, limit: EXPORT_ROW_LIMIT });
}

/** Unit costs and rates carry up to 4 decimals, so they use the 4-dp number format (a 2-dp money cell would fall back to text). */
const col = (key: string, kind: ReportTableColumn['kind'], labelKey = `col.${key}`): ReportTableColumn => ({ key, labelKey, kind });
const nonZero = (amount: string): string | null => (new Decimal(amount).isZero() ? null : amount);

async function godownFilter(ctx: ReportCtx, godownId: string | undefined) {
  return godownId ? [{ labelKey: 'filter.godown', value: await stock.godownNameOf(inv(ctx), godownId) }] : [];
}

async function itemGroupFilters(ctx: ReportCtx, params: { groupId?: string | undefined; categoryId?: string | undefined }) {
  const ids = [params.groupId, params.categoryId].filter((id): id is string => id !== undefined);
  if (ids.length === 0) return [];
  const names = await mastersService.getItemGroupNames(ctx.client, ctx.companyId, ids);
  return [
    ...(params.groupId ? [{ labelKey: 'filter.itemGroup', value: names.get(params.groupId) ?? '' }] : []),
    ...(params.categoryId ? [{ labelKey: 'filter.itemCategory', value: names.get(params.categoryId) ?? '' }] : []),
  ];
}

// ------------------------------------------------------------------ stock summary

registerReport(
  defineReport({
    key: 'stock_summary',
    params: stockSummaryQuery,
    run: async (ctx, params, caller, opts) => {
      const visible = canSeeCost(caller.permissions);
      if (!opts?.export) return stock.stockSummary(inv(ctx), params, visible);
      const data = await stock.stockSummary(inv(ctx), { ...params, ...EXPORT_PAGE }, visible);
      guardTotal(data.total);
      return data;
    },
    toTable: async (ctx, data, params): Promise<ReportTable> => {
      const v = data.valuesVisible;
      const columns = [
        col('item', 'text'),
        col('unit', 'text'),
        col('quantity', 'quantity'),
        ...(v ? [col('unitCost', 'quantity'), col('value', 'money')] : []),
        col('reorderLevel', 'quantity'),
      ];
      const rows: ReportTableRow[] = data.items.map((i) => ({
        kind: 'data',
        depth: 0,
        cells: {
          item: i.name,
          unit: i.unit,
          quantity: i.quantity,
          ...(v ? { unitCost: i.unitCost, value: i.value } : {}),
          reorderLevel: nonZero(i.reorderLevel),
        },
      }));
      if (v && data.totals.totalValue !== null) rows.push({ kind: 'total', depth: 0, cells: { item: { labelKey: 'row.total' }, value: data.totals.totalValue } });
      return {
        titleKey: 'title.stock_summary',
        subtitle: {
          asOf: data.asOf,
          filters: [
            ...(await godownFilter(ctx, params.godownId)),
            ...(params.search ? [{ labelKey: 'filter.search', value: params.search }] : []),
            ...(await itemGroupFilters(ctx, params)),
            ...(params.lowOnly ? [{ labelKey: 'filter.lowOnly', valueKey: 'value.yes' }] : []),
            ...(params.overOnly ? [{ labelKey: 'filter.overOnly', valueKey: 'value.yes' }] : []),
            ...(v ? [{ labelKey: 'filter.valuationMethod', valueKey: `method.${data.method}` }] : []),
          ],
        },
        orientation: v ? 'landscape' : 'portrait',
        columns,
        rows,
        footnoteKeys: [],
      };
    },
  }),
);

// ------------------------------------------------------------------ godown-wise stock

registerReport(
  defineReport({
    key: 'godown_stock',
    params: stockByGodownQuery,
    run: async (ctx, params, caller, opts) => {
      const visible = canSeeCost(caller.permissions);
      if (!opts?.export) return stock.stockByGodown(inv(ctx), params, visible);
      const data = await stock.stockByGodown(inv(ctx), { ...params, ...EXPORT_PAGE }, visible);
      guardTotal(data.total);
      return data;
    },
    toTable: async (ctx, data, params): Promise<ReportTable> => {
      const v = data.valuesVisible;
      const columns = [col('godown', 'text'), col('item', 'text'), col('unit', 'text'), col('quantity', 'quantity'), ...(v ? [col('value', 'money')] : [])];
      const rows: ReportTableRow[] = data.rows.map((r) => ({
        kind: 'data',
        depth: 0,
        cells: { godown: r.godownName, item: r.itemName, unit: r.unit, quantity: r.quantity, ...(v ? { value: r.value } : {}) },
      }));
      if (v) {
        const sum = data.rows.reduce((acc, r) => acc.plus(r.value ?? '0'), new Decimal(0));
        rows.push({ kind: 'total', depth: 0, cells: { godown: { labelKey: 'row.total' }, value: sum.toFixed(2) } });
      }
      return {
        titleKey: 'title.godown_stock',
        subtitle: { asOf: data.asOf, filters: await godownFilter(ctx, params.godownId) },
        orientation: 'portrait',
        columns,
        rows,
        footnoteKeys: [],
      };
    },
  }),
);

// ------------------------------------------------------------------ stock movement (item ledger)

const movementParams = itemLedgerQuery.extend({ itemId: z.string().uuid() });

registerReport(
  defineReport({
    key: 'stock_movement',
    params: movementParams,
    run: async (ctx, params, caller, opts) => {
      const { itemId, ...query } = params;
      const visible = canSeeCost(caller.permissions);
      if (!opts?.export) return stock.itemLedgerPage(inv(ctx), itemId, query, visible);
      // The ledger service pages in memory; a pageSize past its HTTP cap is fine here (the schema is not applied).
      const data = await stock.itemLedgerPage(inv(ctx), itemId, { ...query, ...EXPORT_PAGE }, visible);
      guardTotal(data.total);
      return data;
    },
    toTable: async (ctx, data, params): Promise<ReportTable> => {
      const v = data.valuesVisible;
      const columns = [
        col('date', 'date'),
        col('kind', 'text'),
        col('number', 'text', 'col.documentNumber'),
        col('godown', 'text'),
        col('inQty', 'quantity', 'col.inward'),
        col('outQty', 'quantity', 'col.outward'),
        col('balanceQty', 'quantity', 'col.balanceQty'),
        ...(v ? [col('unitCost', 'quantity', 'col.rate'), col('value', 'money'), col('balanceValue', 'money')] : []),
      ];
      const rows: ReportTableRow[] = [
        { kind: 'subtotal', depth: 0, cells: { kind: { labelKey: 'row.opening' }, balanceQty: data.opening.quantity, ...(v ? { balanceValue: data.opening.value } : {}) } },
      ];
      let inward = new Decimal(0);
      let outward = new Decimal(0);
      for (const r of data.rows) {
        inward = inward.plus(r.inQty);
        outward = outward.plus(r.outQty);
        rows.push({
          kind: 'data',
          depth: 0,
          cells: {
            date: r.date,
            kind: r.kind ? { labelKey: `kind.${r.kind}` } : null,
            number: r.documentNumber,
            godown: r.godownName,
            inQty: nonZero(r.inQty),
            outQty: nonZero(r.outQty),
            balanceQty: r.balanceQty,
            ...(v ? { unitCost: r.unitCost, value: r.inValue !== null && !new Decimal(r.inValue).isZero() ? r.inValue : r.outValue, balanceValue: r.balanceValue } : {}),
          },
        });
      }
      rows.push({ kind: 'total', depth: 0, cells: { kind: { labelKey: 'row.total' }, inQty: inward.toFixed(4), outQty: outward.toFixed(4) } });
      rows.push({ kind: 'subtotal', depth: 0, cells: { kind: { labelKey: 'row.closing' }, balanceQty: data.closing.quantity, ...(v ? { balanceValue: data.closing.value } : {}) } });
      return {
        titleKey: 'title.stock_movement',
        subtitle: {
          ...(params.from && params.to ? { range: { from: params.from, to: params.to } } : {}),
          filters: [
            { labelKey: 'filter.item', value: data.item.name },
            ...(params.from && !params.to ? [{ labelKey: 'filter.from', value: params.from }] : []),
            ...(params.to && !params.from ? [{ labelKey: 'filter.to', value: params.to }] : []),
            ...(await godownFilter(ctx, params.godownId)),
          ],
        },
        orientation: 'landscape',
        columns,
        rows,
        footnoteKeys: [],
      };
    },
  }),
);

// ------------------------------------------------------------------ stock valuation

registerReport(
  defineReport({
    key: 'stock_valuation',
    params: stockValuationQuery,
    run: async (ctx, params, caller, opts) => {
      // Defence in depth: the access row already needs `accounting.view` (D4).
      if (!canSeeCost(caller.permissions)) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'accounting.view' });
      if (!opts?.export) return stock.stockValuationReport(inv(ctx), params);
      const data = await stock.stockValuationReport(inv(ctx), { ...params, ...EXPORT_PAGE });
      guardTotal(data.total);
      return data;
    },
    toTable: async (ctx, data, params): Promise<ReportTable> => {
      const rows: ReportTableRow[] = data.rows.map((r) => ({
        kind: 'data',
        depth: 0,
        cells: {
          item: r.itemName,
          unit: r.unit,
          quantity: r.quantity,
          unitCost: r.unitCost,
          value: r.value,
          costMissing: r.costMissing ? { labelKey: 'value.costMissing' } : null,
        },
      }));
      rows.push({ kind: 'total', depth: 0, cells: { item: { labelKey: 'row.total' }, value: data.totals.value } });
      return {
        titleKey: 'title.stock_valuation',
        subtitle: {
          asOf: data.asOf,
          filters: [
            ...(await godownFilter(ctx, params.godownId)),
            ...(params.search ? [{ labelKey: 'filter.search', value: params.search }] : []),
            { labelKey: 'filter.valuationMethod', valueKey: `method.${data.method}` },
          ],
        },
        orientation: 'landscape',
        columns: [col('item', 'text'), col('unit', 'text'), col('quantity', 'quantity'), col('unitCost', 'quantity'), col('value', 'money'), col('costMissing', 'text')],
        rows,
        footnoteKeys: data.totals.costMissingCount > 0 ? ['footnote.costMissing'] : [],
      };
    },
  }),
);

// ------------------------------------------------------------------ low stock

registerReport(
  defineReport({
    key: 'low_stock',
    params: lowStockQuery,
    run: async (ctx, params) => {
      const data = await stock.lowStockReport(inv(ctx), params);
      guardTotal(data.total);
      return data;
    },
    toTable: async (ctx, data, params): Promise<ReportTable> => ({
      titleKey: 'title.low_stock',
      subtitle: { asOf: data.asOf, filters: await godownFilter(ctx, params.godownId) },
      orientation: 'portrait',
      columns: [col('item', 'text'), col('unit', 'text'), col('quantity', 'quantity'), col('reorderLevel', 'quantity'), col('shortfall', 'quantity')],
      rows: data.rows.map((r) => ({
        kind: 'data',
        depth: 0,
        cells: { item: r.itemName, unit: r.unit, quantity: r.quantity, reorderLevel: r.reorderLevel, shortfall: r.shortfall },
      })),
      footnoteKeys: [],
    }),
  }),
);

// ------------------------------------------------------------------ fast and slow stock (T-6702)

registerReport(
  defineReport({
    key: 'stock_speed',
    params: stockSpeedQuery,
    run: async (ctx, params) => {
      const data = await stock.stockSpeedReport(inv(ctx), params);
      guardTotal(data.total);
      return data;
    },
    toTable: async (_ctx, data, params): Promise<ReportTable> => ({
      titleKey: 'title.stock_speed',
      subtitle: {
        range: { from: data.dateFrom, to: data.dateTo },
        filters: [
          { labelKey: 'filter.fastDays', value: String(data.fastDays) },
          { labelKey: 'filter.slowDays', value: String(data.slowDays) },
          ...(params.speed ? [{ labelKey: 'filter.speed', valueKey: `speed.${params.speed}` }] : []),
          ...(params.search ? [{ labelKey: 'filter.search', value: params.search }] : []),
        ],
      },
      orientation: 'landscape',
      columns: [
        col('item', 'text'),
        col('unit', 'text'),
        col('openingQty', 'quantity'),
        col('inward', 'quantity'),
        col('outward', 'quantity'),
        col('closingQty', 'quantity'),
        col('perDay', 'quantity'),
        col('daysLeft', 'count'),
        col('lastOutOn', 'date'),
        col('speed', 'text'),
      ],
      rows: data.rows.map((r) => ({
        kind: 'data',
        depth: 0,
        cells: {
          item: r.itemName,
          unit: r.unit,
          openingQty: r.opening,
          inward: r.inward,
          outward: r.outward,
          closingQty: r.closing,
          perDay: r.perDay,
          daysLeft: r.daysLeft === null ? null : String(r.daysLeft),
          lastOutOn: r.lastOutOn,
          speed: { labelKey: `speed.${r.speed}` },
        },
      })),
      footnoteKeys: ['footnote.stockSpeed'],
    }),
  }),
);
