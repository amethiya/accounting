import {
  EXPORT_ROW_LIMIT,
  type ReportBalanceCell,
  type ReportCell,
  type ReportColumnKind,
  type ReportKey,
  type ReportTable,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import type { TFunction } from 'i18next';

import { AppError } from '../../common/errors.js';
import { formatAmount, formatDate, formatPercent, formatQuantity } from '../../lib/format.js';

/**
 * T-1702 D1/D3/D8 - helpers around the neutral report table: size guard, label resolution, text formatting for
 * the PDF, filenames. Pure functions; nothing here reads the database.
 */

/** D3: more than `EXPORT_ROW_LIMIT` data rows is a `422 REPORTS_EXPORT_TOO_LARGE`. */
export function assertExportSize(rows: number): void {
  if (rows > EXPORT_ROW_LIMIT) throw new AppError('REPORTS_EXPORT_TOO_LARGE', { rows, limit: EXPORT_ROW_LIMIT });
}

export function dataRowCount(table: ReportTable): number {
  return table.rows.filter((r) => r.kind === 'data').length;
}

/** A money amount that is zero is left blank (a Day Book line is either a debit or a credit). */
export function moneyOrBlank(amount: string): string | null {
  return new Decimal(amount).isZero() ? null : amount;
}

/** `18.0000` as `18%`. */
export const trimPercent = (rate: string): string => `${new Decimal(rate).toString()}%`;

export const balanceCell = (b: ReportBalanceCell): ReportBalanceCell => ({ amount: b.amount, side: b.side });

/** The cell as plain text for the requester's language: labels resolved, money in lakh grouping, dates DD-MM-YYYY. */
export function cellText(kind: ReportColumnKind, cell: ReportCell, t: TFunction): string {
  if (cell === null) return '';
  if (typeof cell === 'object') {
    if ('labelKey' in cell) return t(cell.labelKey);
    return `${formatAmount(cell.amount)} ${t(`side.${cell.side}`)}`;
  }
  switch (kind) {
    case 'date':
      return formatDate(cell);
    case 'money':
    case 'signed_money':
      return formatAmount(cell);
    case 'quantity':
      return formatQuantity(cell);
    case 'percent':
      return formatPercent(cell);
    default:
      return cell;
  }
}

/** Subtitle lines (period or as-of, then filters) in the requester's language. */
export function subtitleLines(table: ReportTable, t: TFunction): { period: string | null; filters: string[] } {
  const { range, asOf } = table.subtitle;
  const period = range
    ? `${t('header.period')}: ${formatDate(range.from)} ${t('header.to')} ${formatDate(range.to)}`
    : asOf
      ? `${t('header.asOf')}: ${formatDate(asOf)}`
      : null;
  const filters = table.subtitle.filters.map((f) => `${t(f.labelKey)}: ${f.valueKey ? t(f.valueKey) : (f.value ?? '')}`);
  return { period, filters };
}

const DATE_PARAMS = new Set(['date', 'dateFrom', 'dateTo']);

/** T-1711: the preamble (party block and letter paragraphs) as plain text in the requester's language. */
export function preambleText(table: ReportTable, t: TFunction): { lines: string[]; paragraphs: string[] } {
  const pre = table.preamble;
  if (!pre) return { lines: [], paragraphs: [] };
  const lines = pre.lines.map((l) => (l.labelKey ? `${t(l.labelKey)}: ${l.value}` : l.value));
  const paragraphs = (pre.paragraphs ?? []).map((p) => {
    const params: Record<string, string> = {};
    for (const [k, v] of Object.entries(p.params ?? {})) {
      params[k] = DATE_PARAMS.has(k) ? formatDate(v) : k === 'amount' ? formatAmount(v) : k === 'side' ? t(`side.${v}`) : v;
    }
    return t(p.key, { ...params, interpolation: { escapeValue: false } });
  });
  return { lines, paragraphs };
}

/** "Dd-mm-yyyy hh:mm" in IST. */
export function istStamp(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('day')}-${get('month')}-${get('year')} ${get('hour')}:${get('minute')}`;
}

/** D8: `<report-key>_<from>_<to>` or `<report-key>_<asOf>`, ASCII `[A-Za-z0-9_-]` only. */
export function fileBaseName(key: ReportKey, table: ReportTable): string {
  const { range, asOf } = table.subtitle;
  const raw = range ? `${key}_${range.from}_${range.to}` : asOf ? `${key}_${asOf}` : key;
  return raw.replace(/[^A-Za-z0-9_-]/g, '_');
}
