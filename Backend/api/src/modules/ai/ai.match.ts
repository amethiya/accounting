import { similarity } from '../../lib/fuzzy.js';

/** Finds our own record for a name read by the AI. The AI company never gets the list of customers, suppliers or items. */
const LEGAL = /\b(private|pvt|limited|ltd|llp|and|the|co|company|m s)\b/g;

export function plainName(value: string): string {
  const base = value.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
  return base.replace(LEGAL, ' ').replace(/\s+/g, ' ').trim() || base;
}

const words = (value: string): string[] => value.split(' ').filter(Boolean);

/** 1 = the same. Words are compared one by one, so order and an extra word matter little. */
export function likeness(a: string, b: string): number {
  const [x, y] = [plainName(a), plainName(b)];
  if (x === '' || y === '') return 0;
  if (x === y) return 1;
  const [few, many] = words(x).length <= words(y).length ? [words(x), words(y)] : [words(y), words(x)];
  const best = few.map((w) => Math.max(...many.map((v) => similarity(w, v))));
  const found = best.reduce((sum, s) => sum + (s >= 0.75 ? s : 0), 0);
  return Math.max(similarity(x, y), (found / few.length) * 0.6 + (found / many.length) * 0.4 - 0.05);
}

const ENOUGH = 0.72;
/** Two records this close to each other are a guess, so neither is chosen. */
const CLEAR_LEAD = 0.05;

export function bestMatch<T>(name: string, rows: readonly T[], labelsOf: (row: T) => (string | null)[]): T | null {
  let best: { row: T; score: number } | null = null;
  let second = 0;
  for (const row of rows) {
    const score = Math.max(0, ...labelsOf(row).map((l) => (l ? likeness(name, l) : 0)));
    if (!best || score > best.score) {
      second = best?.score ?? 0;
      best = { row, score };
    } else if (score > second) second = score;
  }
  return best && best.score >= ENOUGH && (best.score === 1 || best.score - second >= CLEAR_LEAD) ? best.row : null;
}

/** A number as printed ("₹ 1,23,456.50/-") to a plain one, or '' when it is not one. */
export function plainAmount(value: string, decimals = 2): string {
  const m = /^-?\D{0,4}?((?:\d[\d,]*)(?:\.\d+)?)\s*(?:\/-|%|[a-z]{0,6}\.?)?$/i.exec(value.trim());
  if (!m?.[1] || value.trim().startsWith('-')) return '';
  const [whole = '', fraction = ''] = m[1].replace(/,/g, '').split('.');
  if (whole.length > 12) return '';
  const kept = fraction.slice(0, decimals).replace(/0+$/, '');
  return `${whole.replace(/^0+(?=\d)/, '')}${kept ? `.${kept}` : ''}`;
}

/** A real day between ten years ago and today, or null. */
export function plainDate(value: string, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const day = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== value) return null;
  return value <= today && Number(value.slice(0, 4)) >= Number(today.slice(0, 4)) - 10 ? value : null;
}
export const todayIst = (): string => new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
