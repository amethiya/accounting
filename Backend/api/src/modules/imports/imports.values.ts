import { Decimal } from 'decimal.js';

/** Pure readers for the amounts, dates and quantities old accounting software writes. Null = unreadable, never a guess. */

/** `1,23,456.50`, `(-)500`, `500 Dr`, `500.00 Cr`, `-$10 @ ₹80/$ = -₹800.00` (the rupee side). Debit is positive when a side is written. */
export function parseAmount(raw: string): Decimal | null {
  let s = raw.trim();
  if (s === '') return new Decimal(0);
  const eq = s.lastIndexOf('=');
  if (eq >= 0) s = s.slice(eq + 1).trim();
  let sign = 1;
  const side = /\s*\b(dr|cr)\b\.?\s*$/i.exec(s);
  if (side) {
    if (side[1]!.toLowerCase() === 'cr') sign = -1;
    s = s.slice(0, side.index);
  }
  if (/^\(-\)/.test(s)) {
    sign = -sign;
    s = s.slice(3);
  } else if (/^\(.*\)$/.test(s)) {
    sign = -sign;
    s = s.slice(1, -1);
  }
  s = s.replace(/₹|\brs\b\.?|\binr\b/gi, '').replace(/[,\s]/g, '');
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s)) return null;
  return new Decimal(s).times(sign).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/** The leading number of ` 10.500 Kgs` or `2 Box = 20 Nos`; compound forms (`2-6 Doz-Nos`) are unreadable. */
export function parseQuantity(raw: string): Decimal | null {
  const s = raw.trim();
  if (s === '') return new Decimal(0);
  const m = /^(-?[\d,]*\.?\d+)(?=\s|$|[A-Za-z(])/.exec(s);
  if (!m) return null;
  const head = s.split('=')[0]!.trim();
  // `1 Box 5 Pcs`: two numbers before the `=` is a compound quantity.
  if ((head.match(/\d[\d,.]*/g) ?? []).length > 1) return null;
  return new Decimal(m[1]!.replace(/,/g, '')).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
}

/** The number in `125.50/Nos`. */
export function parseRate(raw: string): Decimal | null {
  return parseQuantity(raw.split('/')[0] ?? '');
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function iso(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
const fullYear = (y: string): number => (y.length === 2 ? 2000 + Number(y) : Number(y));

/** ISO, `20250401`, and Indian day-first forms (`1-4-2025`, `01/04/25`, `1-Apr-2025`). */
export function parseDate(raw: string): string | null {
  const s = raw.trim().replace(/[T ]\d{1,2}:\d{2}.*$/, '');
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s) ?? /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/.exec(s);
  if (m) return iso(fullYear(m[3]!), Number(m[2]), Number(m[1]));
  m = /^(\d{1,2})[-/. ]([A-Za-z]{3})[A-Za-z]*[-/. ,]+(\d{4}|\d{2})$/.exec(s);
  if (m) {
    const month = MONTHS.indexOf(m[2]!.toLowerCase());
    return month < 0 ? null : iso(fullYear(m[3]!), month + 1, Number(m[1]));
  }
  return null;
}
