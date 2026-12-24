import { gstRuleDef } from '@books/shared';

import { formatMoney } from './money.js';

const IST = 'Asia/Kolkata';

function localeTag(language: string): string {
  return language.startsWith('hi') ? 'hi-IN' : 'en-IN';
}

/** Today's calendar date in IST as YYYY-MM-DD (ISO dates compare correctly as strings). */
export function todayIst(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: IST, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** "30 Nov" from a stored "11-30". */
export function formatMonthDay(value: string, language: string): string {
  const [mm, dd] = value.split('-').map(Number);
  if (!mm || !dd) return value;
  return new Intl.DateTimeFormat(localeTag(language), { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, mm - 1, dd)));
}

/** Long month name for the month select. */
export function monthName(month: number, language: string): string {
  return new Intl.DateTimeFormat(localeTag(language), { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, month - 1, 1)));
}

/** A rule value shown by its kind. Money stays a decimal string (never a JS number). Unknown keys show the raw text. */
export function formatRuleValue(key: string, value: string, language: string): string {
  const def = gstRuleDef(key);
  if (!def) return value;
  switch (def.kind) {
    case 'money':
      return formatMoney(value);
    case 'monthDay':
      return formatMonthDay(value, language);
    case 'integer':
    case 'text':
      return value;
  }
}
