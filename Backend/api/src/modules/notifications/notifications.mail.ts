import { gstPeriod, periodLabel, type NotificationParams } from '@books/shared';

import type { AlertRow } from './notifications.types.js';
import { env } from '../../config/env.js';
import { translatorFor } from '../../i18n/index.js';
import { escapeHtml } from '../../lib/html.js';
import type { MailMessage } from '../../lib/mailer.js';
import { brandedAppUrl } from '../branding/branding.app-url.js';
import { wrapEmail } from '../branding/branding.email-layout.js';
import type { DocumentBrand } from '../branding/branding.service.js';

/**
 * T-2601 - the email copy of one or more alerts. It says what happened and links into the app; it never carries an
 * amount, a comment or a rejection reason, because mail can be forwarded. The link opens the alert after sign-in.
 */
export interface AlertMailInput {
  to: string;
  fullName: string;
  locale: string | null;
  brand: DocumentBrand;
  alerts: { row: Pick<AlertRow, 'id' | 'kind' | 'params'>; companyName: string | null }[];
}

type T = ReturnType<typeof translatorFor>['t'];

const RETURN_NAME = { gstr1: 'GSTR-1', gstr3b: 'GSTR-3B' } as const;
/** "Nov 2026", "Jul-Sep 2026", or a financial year as it is. */
const periodText = (period: string | undefined, locale: string): string => (period && gstPeriod.safeParse(period).success ? periodLabel(period, locale) : (period ?? ''));

function valuesOf(t: T, locale: string, p: NotificationParams): Record<string, string | number> {
  const document = p.documentType ? t(`notification.document.${p.documentType}` as never, { defaultValue: t('notification.document.other' as never) }) : '';
  const [y, m, d] = (p.dueOn ?? '').split('-').map(Number);
  return {
    document: [document, p.number].filter(Boolean).join(' '),
    party: p.party ?? '',
    ref: p.ref ?? '',
    title: p.title ?? '',
    count: p.count ?? 0,
    period: periodText(p.period, locale),
    figures: p.returnType ? `${RETURN_NAME[p.returnType]}, ${periodText(p.period, locale)}` : t('notification.yearAccounts' as never, { period: p.period ?? '' }),
    paper: p.paperKind ? t(`notification.paper.${p.paperKind}` as never) : '',
    returnType: RETURN_NAME[p.returnType ?? 'gstr3b'],
    dueOn: p.dueOn ? new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-GB', { dateStyle: 'medium', timeZone: 'UTC' }).format(Date.UTC(y!, m! - 1, d!)) : '',
  };
}

export function alertSentence(row: Pick<AlertRow, 'kind' | 'params'>, locale: string | null): string {
  const tr = translatorFor(locale);
  return tr.t(`notification.text.${row.kind}` as never, valuesOf(tr.t, tr.locale, row.params));
}

export function renderAlertMail(input: AlertMailInput): MailMessage {
  const { t, locale } = translatorFor(input.locale);
  const base = `${brandedAppUrl(env.WEB_APP_URL.replace(/\/+$/, ''), input.brand.partnerSlug)}/notifications`;
  const lines = input.alerts.map((a) => ({
    text: a.companyName ? `${a.companyName}: ${alertSentence(a.row, locale)}` : alertSentence(a.row, locale),
    url: `${base}?open=${a.row.id}`,
  }));
  const single = lines.length === 1 ? lines[0]! : null;
  const greeting = t('notification.greeting', { fullName: input.fullName });
  const intro = single ? '' : t('notification.intro');
  const why = t('notification.why');

  const bodyText = [greeting, '', ...(intro ? [intro, ''] : []), ...lines.flatMap((l) => [`- ${l.text}`, `  ${l.url}`, '']), why, ''].join('\n');
  const link = (l: { url: string }, label: string): string => `<a href="${escapeHtml(l.url)}">${escapeHtml(label)}</a>`;
  const bodyHtml = [
    `<p>${escapeHtml(greeting)}</p>`,
    ...(single
      ? [`<p>${escapeHtml(single.text)}</p>`, `<p>${link(single, t('notification.open'))}</p>`]
      : [`<p>${escapeHtml(intro)}</p>`, '<ul>', ...lines.map((l) => `<li>${link(l, l.text)}</li>`), '</ul>']),
    `<p>${escapeHtml(why)}</p>`,
  ].join('\n');
  const wrapped = wrapEmail({ brand: input.brand, bodyHtml, bodyText, locale, showLogo: true });
  return {
    to: input.to,
    subject: single ? single.text : t('notification.digestSubject', { count: lines.length }),
    text: wrapped.text,
    html: wrapped.html,
    fromName: input.brand.emailSenderName ?? input.brand.name,
  };
}
