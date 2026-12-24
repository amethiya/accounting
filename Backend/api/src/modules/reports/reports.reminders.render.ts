import { REMINDER_PLACEHOLDERS, type LocaleCode, type OutstandingBillRow } from '@books/shared';

import { translatorFor } from '../../i18n/index.js';
import { escapeHtml, html } from '../../lib/html.js';

/**
 * T-1712 D2: the reminder email. The text the user typed is sent as written (D1); the only generated part is the
 * factual table of open items, with column labels from the server `mail` namespace in the company's default
 * language. HTML is escaped (`lib/html.ts`); no brand colours (M27 brings branded email). Pure: no I/O.
 */

/** Indian digit grouping (12,34,567.50) on a decimal string; never a JavaScript number. */
export function formatInr(amount: string): string {
  const negative = amount.startsWith('-');
  const [whole = '0', frac = '00'] = (negative ? amount.slice(1) : amount).split('.');
  const last3 = whole.slice(-3);
  const rest = whole.slice(0, -3);
  const grouped = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}` : last3;
  return `${negative ? '-' : ''}${grouped}.${frac.padEnd(2, '0').slice(0, 2)}`;
}

/** `2026-10-26` -> `26-10-2026`. */
export function formatDate(iso: string | null): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}

export interface ReminderMailInput {
  body: string;
  items: OutstandingBillRow[] | null;
  total: string;
  asOf: string;
  locale: string | null;
}

export function renderReminderBody(input: ReminderMailInput): { text: string; html: string } {
  const { t } = translatorFor(input.locale);
  const typedHtml = input.body
    .split(/\r\n|\r|\n/)
    .map((line) => escapeHtml(line))
    .join('<br>\n');
  if (!input.items) return { text: input.body, html: `<p>${typedHtml}</p>` };

  const noNumber = t('paymentReminder.noNumber');
  const headers = [
    t('paymentReminder.col.number'),
    t('paymentReminder.col.date'),
    t('paymentReminder.col.dueDate'),
    t('paymentReminder.col.daysOverdue'),
    t('paymentReminder.col.balance'),
  ];
  const lines = input.items.map((i) => [i.number ?? noNumber, formatDate(i.date), formatDate(i.dueDate), String(i.overdueDays), formatInr(i.balance)]);
  const heading = `${t('paymentReminder.openItemsHeading')} (${t('paymentReminder.asOf', { date: formatDate(input.asOf) })})`;
  const totalLabel = t('paymentReminder.total');

  const text = [input.body, '', heading, headers.join(' | '), ...lines.map((l) => l.join(' | ')), `${totalLabel}: ${formatInr(input.total)}`, ''].join('\n');

  const head = headers.map((h) => html`<th align="left">${h}</th>`);
  const rows = lines.map(
    (l) => html`<tr><td>${l[0]}</td><td>${l[1]}</td><td>${l[2]}</td><td align="right">${l[3]}</td><td align="right">${l[4]}</td></tr>`,
  );
  const table = html`<p><strong>${heading}</strong></p>
<table border="1" cellpadding="6" cellspacing="0">
<thead><tr>${head}</tr></thead>
<tbody>${rows}</tbody>
<tfoot><tr><td colspan="4"><strong>${totalLabel}</strong></td><td align="right"><strong>${formatInr(input.total)}</strong></td></tr></tfoot>
</table>`;
  return { text, html: `<p>${typedHtml}</p>\n${table.value}` };
}

// ---------------------------------------------------------------- the editable template (Q-RPT-02 A)

export type TemplateVars = Record<(typeof REMINDER_PLACEHOLDERS)[number], string>;

/** The built-in default for a language, with the placeholders left as literal `{{name}}` text. */
export function defaultTemplate(locale: LocaleCode): { subject: string; body: string } {
  const { t } = translatorFor(locale);
  const literal = Object.fromEntries(REMINDER_PLACEHOLDERS.map((p) => [p, `{{${p}}}`]));
  return { subject: t('paymentReminder.default.subject', literal), body: t('paymentReminder.default.body', literal) };
}

/** Placeholders used in `text` that are not on the allowed list (empty when the text is safe to save). */
export function unknownPlaceholders(text: string): string[] {
  const allowed: readonly string[] = REMINDER_PLACEHOLDERS;
  return [...new Set([...text.matchAll(/\{\{\s*([^{}]*?)\s*\}\}/g)].map((m) => m[1] ?? ''))].filter((name) => !allowed.includes(name));
}

/** Fills the allowed placeholders; plain text in, plain text out (the HTML part escapes it later). */
export function fillTemplate(text: string, vars: TemplateVars): string {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (whole, name: string) => (name in vars ? vars[name as keyof TemplateVars] : whole));
}
