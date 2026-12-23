import type { PortalUploadKind } from '@books/shared';

/**
 * Reads the few words a customer writes next to a photo, or in answer to a question, in English, Hindi and Hindi in
 * English letters. Whatever is not understood is left alone: the accountant still sees the paper.
 */
const KINDS: [Exclude<PortalUploadKind, 'other'>, RegExp][] = [
  // "Bank statement of sales account" is a statement, so statements are looked for first.
  ['bank_statement', /\b(bank|statement|passbook)\b|बैंक|स्टेटमेंट|पासबुक/i],
  ['purchase_bill', /\b(purchases?|kharid|khareed|kharidi)\b|खरीद|ख़रीद/i],
  ['sales_bill', /\b(sales?|bikri|vikri)\b|बिक्री|सेल/i],
  ['expense', /\b(expenses?|kharch|kharcha)\b|खर्च|ख़र्च/i],
];
/** The order in the question we ask, so "2" means the second one. */
export const KIND_ANSWERS = ['sales_bill', 'purchase_bill', 'expense', 'bank_statement'] as const;

const MONTHS: RegExp[] = [
  /\bjan(uary)?\b|जनवरी/i, /\bfeb(ruary)?\b|फरवरी|फ़रवरी/i, /\bmar(ch)?\b|मार्च/i, /\bapr(il)?\b|अप्रैल/i, /^\W*(\w+\W+){0,2}may(\W+\w+){0,2}\W*$|मई/i, /\bjune?\b|जून/i,
  /\bjuly?\b|जुलाई/i, /\baug(ust)?\b|अगस्त/i, /\bsept?(ember)?\b|सितंबर|सितम्बर/i, /\boct(ober)?\b|अक्टूबर/i, /\bnov(ember)?\b|नवंबर|नवम्बर/i, /\bdec(ember)?\b|दिसंबर|दिसम्बर/i,
];

export interface Words {
  kind: Exclude<PortalUploadKind, 'other'> | null;
  /** YYYY-MM */
  period: string | null;
  /** A plain number, the answer to a numbered question. */
  number: number | null;
  /** "Change company". */
  change: boolean;
}

/** `today` is YYYY-MM-DD. A month without a year is the latest one that is not in the future. */
export function readWords(text: string, today: string): Words {
  const plain = text.trim();
  const number = /^[1-9][0-9]?\.?$/.test(plain) ? Number.parseInt(plain, 10) : null;
  const kind = KINDS.find(([, re]) => re.test(plain))?.[0] ?? null;
  const month = MONTHS.findIndex((re) => re.test(plain));
  let period: string | null = null;
  if (month >= 0) {
    const mm = String(month + 1).padStart(2, '0');
    const thisYear = Number(today.slice(0, 4));
    const written = /\b(20\d{2})\b/.exec(plain)?.[1];
    const year = written ? Number(written) : `${thisYear}-${mm}` <= today.slice(0, 7) ? thisYear : thisYear - 1;
    period = `${year}-${mm}` <= today.slice(0, 7) ? `${year}-${mm}` : null;
  }
  return { kind, period, number, change: /^\s*(change|company|badlo)\s*$|^\s*बदलें\s*$/i.test(plain) };
}

/** Early in a month people send what is left of the month before. */
export const LAST_MONTH_UNTIL_DAY = 10;
export function likelyPeriod(today: string): string {
  if (Number(today.slice(8, 10)) > LAST_MONTH_UNTIL_DAY) return today.slice(0, 7);
  return new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7);
}
