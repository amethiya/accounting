import type {
  Gstr1B2csRow,
  Gstr1DocRow,
  Gstr1DocsRow,
  Gstr1EcoRow,
  Gstr1HsnRow,
  Gstr1NilRow,
  Gstr1SectionTotals,
} from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { Link } from 'react-router-dom';

import { RateCell } from './RateCell.js';
import { stateName } from '../../../shared/i18n/index.js';
import type { GstT } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { formatCount } from '../../../shared/lib/format-count.js';
import { formatMoney, formatPercent, formatQuantity } from '../../../shared/lib/money.js';

const LINK =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function moneyCol<T>(id: string, header: string, pick: (row: T) => string): ColumnDef<T, unknown> {
  return { id, header, cell: ({ row }) => formatMoney(pick(row.original)), meta: { kind: 'money', mobile: 'detail' } };
}

/** "27 · Maharashtra": the two-digit code with its state name. */
function posText(t: GstT, code: string): string {
  const name = stateName(t, code);
  return name === code ? code : `${code} · ${name}`;
}

function taxCols<T extends { taxable: string; igst: string; cgst: string; sgst: string; cess: string }>(t: GstT): ColumnDef<T, unknown>[] {
  return [
    moneyCol<T>('taxable', t('gst:gstr1.col.taxable'), (r) => r.taxable),
    moneyCol<T>('igst', t('gst:gstr1.col.igst'), (r) => r.igst),
    moneyCol<T>('cgst', t('gst:gstr1.col.cgst'), (r) => r.cgst),
    moneyCol<T>('sgst', t('gst:gstr1.col.sgst'), (r) => r.sgst),
    moneyCol<T>('cess', t('gst:gstr1.col.cess'), (r) => r.cess),
  ];
}

/** B2B, B2CL, CDNR, CDNUR and exports: one row per document (T-1912 D3). */
export function docColumns(t: GstT, opts: { creditNote: boolean; showGstin: boolean }): ColumnDef<Gstr1DocRow, unknown>[] {
  const cols: ColumnDef<Gstr1DocRow, unknown>[] = [
    {
      id: 'number',
      header: t('gst:gstr1.col.number'),
      // A sale of an online shop came in with its file and has no page of its own.
      cell: ({ row }) => row.original.viaShop ? <span className="font-medium text-text">{row.original.number}</span> : (
        <Link
          to={row.original.documentType === 'credit_note' ? `/sales/credit-notes/${row.original.documentId}` : `/sales/invoices/${row.original.documentId}`}
          className={LINK}
        >
          {row.original.number}
        </Link>
      ),
      meta: { mobile: 'title', kind: 'text' },
    },
    { id: 'date', header: t('gst:gstr1.col.date'), cell: ({ row }) => formatDate(row.original.date), meta: { kind: 'date', mobile: 'subtitle' } },
  ];
  if (opts.creditNote) {
    cols.push({
      id: 'against',
      header: t('gst:gstr1.col.against'),
      cell: ({ row }) =>
        row.original.original ? (
          <span className="tabular-nums">
            {row.original.original.number}
            <span className="ml-1 text-text-muted">({formatDate(row.original.original.date)})</span>
          </span>
        ) : (
          <span className="text-text-muted">-</span>
        ),
      meta: { mobile: 'detail' },
    });
  }
  cols.push({
    id: 'party',
    header: t('gst:gstr1.col.party'),
    cell: ({ row }) => row.original.counterpartyName,
    meta: { mobile: 'detail' },
  });
  if (opts.showGstin) {
    cols.push({
      id: 'gstin',
      header: t('gst:gstr1.col.gstin'),
      cell: ({ row }) => <span className="tabular-nums">{row.original.counterpartyGstin ?? '-'}</span>,
      meta: { mobile: 'detail' },
    });
  }
  cols.push(
    { id: 'pos', header: t('gst:gstr1.col.pos'), cell: ({ row }) => posText(t, row.original.placeOfSupply), meta: { mobile: 'detail' } },
    moneyCol<Gstr1DocRow>('invoiceValue', t('gst:gstr1.col.invoiceValue'), (r) => r.invoiceValue),
    { id: 'rates', header: t('gst:gstr1.col.rates'), cell: ({ row }) => <RateCell items={row.original.items} t={t} />, meta: { mobile: 'detail' } },
    ...taxCols<Gstr1DocRow>(t),
  );
  return cols;
}

export function b2csColumns(t: GstT): ColumnDef<Gstr1B2csRow, unknown>[] {
  return [
    { id: 'pos', header: t('gst:gstr1.col.pos'), cell: ({ row }) => posText(t, row.original.placeOfSupply), meta: { mobile: 'title' } },
    {
      id: 'supply',
      header: t('gst:gstr1.col.supplyType'),
      cell: ({ row }) => t(`gst:gstr1.supply.${row.original.supplyType}`),
      meta: { mobile: 'subtitle' },
    },
    { id: 'rate', header: t('gst:gstr1.col.rate'), cell: ({ row }) => formatPercent(row.original.rate), meta: { kind: 'number', mobile: 'detail' } },
    ...taxCols<Gstr1B2csRow>(t),
  ];
}

export function nilColumns(t: GstT): ColumnDef<Gstr1NilRow, unknown>[] {
  return [
    { id: 'supply', header: t('gst:gstr1.col.supplyType'), cell: ({ row }) => t(`gst:gstr1.nilSupply.${row.original.supplyType}`), meta: { mobile: 'title' } },
    moneyCol<Gstr1NilRow>('nilRated', t('gst:gstr1.col.nilRated'), (r) => r.nilRated),
    moneyCol<Gstr1NilRow>('exempt', t('gst:gstr1.col.exempt'), (r) => r.exempt),
    moneyCol<Gstr1NilRow>('nonGst', t('gst:gstr1.col.nonGst'), (r) => r.nonGst),
  ];
}

export function hsnColumns(t: GstT, showSplit: boolean): ColumnDef<Gstr1HsnRow, unknown>[] {
  const cols: ColumnDef<Gstr1HsnRow, unknown>[] = [
    { id: 'hsn', header: t('gst:gstr1.col.hsn'), cell: ({ row }) => <span className="font-medium tabular-nums">{row.original.hsn}</span>, meta: { mobile: 'title' } },
    { id: 'description', header: t('gst:gstr1.col.description'), cell: ({ row }) => row.original.description || '-', meta: { mobile: 'subtitle' } },
  ];
  if (showSplit) {
    cols.push({
      id: 'split',
      header: t('gst:gstr1.col.split'),
      cell: ({ row }) => (row.original.split ? t(`gst:gstr1.split.${row.original.split}`) : '-'),
      meta: { mobile: 'detail' },
    });
  }
  cols.push(
    { id: 'uqc', header: t('gst:gstr1.col.uqc'), cell: ({ row }) => row.original.uqc, meta: { mobile: 'detail' } },
    {
      id: 'quantity',
      header: t('gst:gstr1.col.quantity'),
      cell: ({ row }) => (row.original.uqc === 'NA' ? 'NA' : formatQuantity(row.original.quantity)),
      meta: { kind: 'number', mobile: 'detail' },
    },
    { id: 'rate', header: t('gst:gstr1.col.rate'), cell: ({ row }) => formatPercent(row.original.rate), meta: { kind: 'number', mobile: 'detail' } },
    moneyCol<Gstr1HsnRow>('totalValue', t('gst:gstr1.col.totalValue'), (r) => r.totalValue),
    ...taxCols<Gstr1HsnRow>(t),
  );
  return cols;
}

export function docsColumns(t: GstT): ColumnDef<Gstr1DocsRow, unknown>[] {
  const num = (id: string, header: string, pick: (r: Gstr1DocsRow) => number): ColumnDef<Gstr1DocsRow, unknown> => ({
    id,
    header,
    cell: ({ row }) => formatCount(pick(row.original)),
    meta: { kind: 'number', mobile: 'detail' },
  });
  return [
    { id: 'type', header: t('gst:gstr1.col.docType'), cell: ({ row }) => t(`gst:gstr1.docType.${row.original.docType}`), meta: { mobile: 'title' } },
    { id: 'series', header: t('gst:gstr1.col.series'), cell: ({ row }) => row.original.seriesKey || '-', meta: { mobile: 'subtitle' } },
    { id: 'from', header: t('gst:gstr1.col.from'), cell: ({ row }) => <span className="tabular-nums">{row.original.from}</span>, meta: { mobile: 'detail' } },
    { id: 'to', header: t('gst:gstr1.col.to'), cell: ({ row }) => <span className="tabular-nums">{row.original.to}</span>, meta: { mobile: 'detail' } },
    num('total', t('gst:gstr1.col.total'), (r) => r.total),
    num('cancelled', t('gst:gstr1.col.cancelled'), (r) => r.cancelled),
    num('netIssued', t('gst:gstr1.col.netIssued'), (r) => r.netIssued),
  ];
}

export function ecoColumns(t: GstT): ColumnDef<Gstr1EcoRow, unknown>[] {
  return [
    { id: 'shop', header: t('gst:gstr1.col.shop'), cell: ({ row }) => <span className="font-medium text-text">{row.original.shopName}</span>, meta: { mobile: 'title' } },
    {
      id: 'gstin',
      header: t('gst:gstr1.col.shopGstin'),
      cell: ({ row }) =>
        row.original.shopGstin ? (
          <span className="tabular-nums">{row.original.shopGstin}</span>
        ) : (
          <Link to="/online-sales" className={LINK}>
            {t('gst:gstr1.addShopGstin')}
          </Link>
        ),
      meta: { mobile: 'subtitle' },
    },
    ...taxCols<Gstr1EcoRow>(t),
  ];
}

/** Totals-row cells from a whole-section total. */
export function totalCells(totals: Gstr1SectionTotals, withInvoiceValue: boolean): Record<string, string> {
  const cells: Record<string, string> = {
    taxable: formatMoney(totals.taxable),
    igst: formatMoney(totals.igst),
    cgst: formatMoney(totals.cgst),
    sgst: formatMoney(totals.sgst),
    cess: formatMoney(totals.cess),
  };
  if (withInvoiceValue) cells['invoiceValue'] = formatMoney(totals.invoiceValue);
  return cells;
}
