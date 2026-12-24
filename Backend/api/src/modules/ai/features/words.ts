import type { AiBusinessNote, AiLanguage, AiReminderLanguage, AiReminderText, AI_REMINDER_TONES } from '@books/shared';
import { Decimal } from 'decimal.js';
import { z } from 'zod';

import { formatRupees } from '../../../lib/format.js';
import { businessSummary } from '../../dashboard/dashboard.service.js';
import { AiStop, question, type CompanyFeature } from '../ai.types.js';

// ------------------------------------------------------------------ a payment reminder

const LANGUAGES: Record<AiReminderLanguage, string> = { en: 'English', hi: 'Hindi', gu: 'Gujarati', mr: 'Marathi', ta: 'Tamil', te: 'Telugu', kn: 'Kannada', bn: 'Bengali', pa: 'Punjabi (Gurmukhi script)' };
const TONES: Record<(typeof AI_REMINDER_TONES)[number], string> = {
  friendly: 'warm and friendly, as a first gentle reminder between people who like doing business together',
  firm: 'polite but firm, as a second reminder that asks for a payment date',
  final: 'serious and respectful, as a last reminder before the business stops giving credit. No threats and no legal words',
};
const PLACES = ['{customer}', '{company}', '{amount}'];
const strangePlace = (text: string): boolean => (text.match(/\{[^}]*\}?/g) ?? []).some((p) => !PLACES.includes(p));

export const reminderText: CompanyFeature = {
  over: 'company',
  needs: 'sales.share',
  // Names and the amount are put in on the screen, so nothing of the customer is sent.
  sendsData: false,
  prepare: async (_ctx, { tone, language }: { tone: keyof typeof TONES; language: AiReminderLanguage }) =>
    question({
      tier: 'small',
      system: `You write short payment reminders for small businesses in India. Write in ${LANGUAGES[language]}, ${TONES[tone]}.
Use these places exactly as written, in Latin letters and braces: {customer} for the customer's name, {amount} for the amount due with its currency sign, {company} for the business that is owed. Use no other places, and make up no dates, bill numbers, phone numbers or bank details.
The message has 3 to 5 short sentences, starts with a greeting to {customer} and ends with {company}. Plain text, no markdown.`,
      parts: [{ text: 'Write the subject and the message.' }],
      schema: z.object({ subject: z.string(), body: z.string() }),
      maxTokens: 3000,
      finish: async (_after, a): Promise<AiReminderText> => {
        const text = { subject: a.subject.trim().slice(0, 150), body: a.body.trim().slice(0, 1500) };
        if (text.subject === '' || !text.body.includes('{amount}') || strangePlace(text.subject + text.body)) throw new AiStop('unreadable');
        return text;
      },
    }),
};

// ------------------------------------------------------------------ my business in simple words

const ANY_DIGIT = /\p{Nd}/u;

/** Puts the real figures in. A sentence with a figure of the model's own, or an unknown place, is dropped. */
export function fillFigures(lines: string[], facts: ReadonlyMap<string, string>): string[] {
  return lines.flatMap((line) => {
    const text = line.trim();
    const places = text.match(/\{[^}]*\}?/g) ?? [];
    if (text === '' || places.some((p) => !facts.has(p)) || ANY_DIGIT.test(text.replace(/\{[^}]*\}/g, ''))) return [];
    return [text.replace(/\{[^}]*\}/g, (p) => facts.get(p) ?? p).slice(0, 400)];
  });
}

export const businessNote: CompanyFeature = {
  over: 'company',
  needs: 'company.view',
  sendsData: true,
  prepare: async (ctx, { language }: { language: AiLanguage }) => {
    // The same figures, under the same permissions, as the dashboard.
    const s = await businessSummary(ctx, { userId: ctx.actor.userId, permissions: ctx.permissions }, { period: 'lastMonth' });
    const facts = new Map<string, string>();
    const told: string[] = [];
    const add = (place: string, value: string, means: string) => {
      facts.set(place, value);
      told.push(`${place} = ${value}: ${means}`);
    };
    const change = (place: string, pct: string | null, what: string) => {
      if (pct === null || new Decimal(pct).isZero()) return;
      const up = new Decimal(pct).gt(0);
      add(place, `${new Decimal(pct).abs().toString()}%`, `${what} went ${up ? 'UP' : 'DOWN'} by this much against the month before`);
    };
    const amount = (value: string): boolean => !new Decimal(value).isZero();
    if (s.sales && (amount(s.sales.net) || amount(s.sales.previousNet))) {
      add('{sales}', formatRupees(s.sales.net), 'sales last month, before tax, after returns');
      change('{sales_change}', s.sales.changePct, 'sales');
    }
    if (s.purchases && amount(s.purchases.net)) {
      add('{purchases}', formatRupees(s.purchases.net), 'goods and services bought last month');
      change('{purchases_change}', s.purchases.changePct, 'purchases');
    }
    if (s.expenses && amount(s.expenses.total)) {
      add('{expenses}', formatRupees(s.expenses.total), 'running expenses last month');
      change('{expenses_change}', s.expenses.changePct, 'expenses');
    }
    if (s.receivables && amount(s.receivables.openTotal)) {
      add('{to_receive}', formatRupees(s.receivables.openTotal), 'customers still owe this in all');
      if (amount(s.receivables.overdue)) add('{to_receive_late}', formatRupees(s.receivables.overdue), 'of that, past the due date');
    }
    if (s.payables && amount(s.payables.openTotal)) {
      add('{to_pay}', formatRupees(s.payables.openTotal), 'the business still owes suppliers this in all');
      if (amount(s.payables.overdue)) add('{to_pay_late}', formatRupees(s.payables.overdue), 'of that, past the due date');
    }
    if (s.cashBank && amount(s.cashBank.total.amount)) {
      const { amount: held, side } = s.cashBank.total;
      add('{money}', formatRupees(held), side === 'dr' ? 'cash and bank together at the end of the month' : 'cash and bank together were BELOW zero by this much at the end of the month');
    }
    if (facts.size === 0) throw new AiStop('nothing');
    return question({
      tier: 'small',
      system: `You explain last month to the owner of a small business in India who does not know accounting. Write in ${language === 'hi' ? 'simple everyday Hindi in Devanagari script' : 'simple everyday English'}, 3 to 6 short sentences, each one on its own. Say what happened, then what to look at first. Be calm and honest.
Never write a number yourself, neither in digits nor in words. Where a figure belongs, write its place exactly as given, such as {sales}. Use only the places given. Say nothing the figures do not show, and do not call sales minus expenses a profit.`,
      parts: [{ text: `Figures for ${s.period.from} to ${s.period.to}:\n${told.join('\n')}` }],
      schema: z.object({ sentences: z.array(z.string()) }),
      maxTokens: 4000,
      finish: async (_after, a): Promise<AiBusinessNote> => {
        const lines = fillFigures(a.sentences, facts).slice(0, 8);
        if (lines.length === 0) throw new AiStop('unreadable');
        return { from: s.period.from, to: s.period.to, language, lines };
      },
    });
  },
};
