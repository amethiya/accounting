import { formatDate } from '../../../shared/lib/dates.js';
import { formatDrCr, formatMoney, formatPercent, formatQuantity } from '../../../shared/lib/money.js';

export type ReportColumnKind = 'text' | 'date' | 'money' | 'signed_money' | 'balance' | 'quantity' | 'count' | 'percent';

/** A balance value: an unsigned decimal string and its side (never a JS number). */
export interface ReportBalanceValue {
  amount: string;
  side: 'dr' | 'cr';
}

function isBalance(value: unknown): value is ReportBalanceValue {
  return typeof value === 'object' && value !== null && 'amount' in value && 'side' in value;
}

/** Formats a cell from its server value. Money stays a decimal string end to end. */
export function formatReportCell(kind: ReportColumnKind, value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  switch (kind) {
    case 'date':
      return typeof value === 'string' ? formatDate(value) : '';
    case 'money':
    case 'signed_money':
      return typeof value === 'string' ? formatMoney(value) : '';
    case 'balance':
      return isBalance(value) ? formatDrCr(value.amount, value.side) : '';
    case 'quantity':
      return typeof value === 'string' ? formatQuantity(value) : '';
    case 'percent':
      return typeof value === 'string' ? formatPercent(value) : '';
    case 'count':
    case 'text':
    default:
      return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  }
}

