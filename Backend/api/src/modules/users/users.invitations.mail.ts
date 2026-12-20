import { env } from '../../config/env.js';
import { translatorFor } from '../../i18n/index.js';
import { brandedAppUrl } from '../branding/branding.app-url.js';
import { wrapEmail } from '../branding/branding.email-layout.js';
import type { DocumentBrand } from '../branding/branding.service.js';

/**
 * The invitation e-mail (T-0703 D5, D9). The link keeps the token in the URL
 * FRAGMENT so it never reaches a server log or a Referer header. The copy comes
 * from the server-side i18n files and names no product or brand.
 */
export interface InvitationMailInput {
  to: string;
  token: string;
  fullName: string;
  inviterName: string;
  scopeName: string;
  roleNames: string[];
  locale: string | null;
  expiresAt: Date;
  /** T-2303: the brand of the invitation's scope (its partner's, else the platform default). */
  brand: DocumentBrand;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function acceptLink(token: string, partnerSlug: string | null = null): string {
  return `${brandedAppUrl(env.WEB_APP_URL.replace(/\/+$/, ''), partnerSlug)}/accept-invite#token=${encodeURIComponent(token)}`;
}

export function renderInvitationEmail(input: InvitationMailInput): { to: string; subject: string; text: string; html: string; fromName: string } {
  const { t, locale } = translatorFor(input.locale);
  const expiresAt = new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }).format(input.expiresAt) + ' UTC';
  const values = { fullName: input.fullName, inviterName: input.inviterName, scopeName: input.scopeName, roles: input.roleNames.join(', '), expiresAt };
  const link = acceptLink(input.token, input.brand.partnerSlug);

  const subject = t('invitation.subject', values);
  const bodyText = [t('invitation.greeting', values), '', t('invitation.body', values), '', t('invitation.action', values), link, '', t('invitation.expiry', values), '', t('invitation.ignore', values), ''].join('\n');

  // Values are escaped here, not by i18next, so the plain-text version stays literal.
  const safe = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, escapeHtml(value)]));
  const bodyHtml = [
    '<p>' + t('invitation.greeting', safe) + '</p>',
    '<p>' + t('invitation.body', safe) + '</p>',
    '<p>' + t('invitation.action', safe) + '<br><a href="' + escapeHtml(link) + '">' + escapeHtml(link) + '</a></p>',
    '<p>' + t('invitation.expiry', safe) + '</p>',
    '<p>' + t('invitation.ignore', safe) + '</p>',
  ].join('\n');
  const wrapped = wrapEmail({ brand: input.brand, bodyHtml, bodyText, locale, showLogo: true });
  return { to: input.to, subject, text: wrapped.text, html: wrapped.html, fromName: input.brand.emailSenderName ?? input.brand.name };
}
