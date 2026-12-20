import { REMINDER_PLACEHOLDERS, type LocaleCode, type OutstandingBillRow } from '@books/shared';
/**
 * T-1712 D2: the reminder email. The text the user typed is sent as written (D1); the only generated part is the
 * factual table of open items, with column labels from the server `mail` namespace in the company's default
 * language. HTML is escaped (`lib/html.ts`); no brand colours (M27 brings branded email). Pure: no I/O.
 */
/** Indian digit grouping (12,34,567.50) on a decimal string; never a JavaScript number. */
export declare function formatInr(amount: string): string;
/** `2026-10-26` -> `26-10-2026`. */
export declare function formatDate(iso: string | null): string;
export interface ReminderMailInput {
    body: string;
    items: OutstandingBillRow[] | null;
    total: string;
    asOf: string;
    locale: string | null;
}
export declare function renderReminderBody(input: ReminderMailInput): {
    text: string;
    html: string;
};
export type TemplateVars = Record<(typeof REMINDER_PLACEHOLDERS)[number], string>;
/** The built-in default for a language, with the placeholders left as literal `{{name}}` text. */
export declare function defaultTemplate(locale: LocaleCode): {
    subject: string;
    body: string;
};
/** Placeholders used in `text` that are not on the allowed list (empty when the text is safe to save). */
export declare function unknownPlaceholders(text: string): string[];
/** Fills the allowed placeholders; plain text in, plain text out (the HTML part escapes it later). */
export declare function fillTemplate(text: string, vars: TemplateVars): string;
