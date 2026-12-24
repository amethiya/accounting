import type { DocumentBrand } from './branding.service.js';
import { API_PUBLIC_URL, env } from '../../config/env.js';
import { translatorFor } from '../../i18n/index.js';
import { escapeHtml } from '../../lib/html.js';

/**
 * T-2303 D1: the one renderer for every branded mail. Pure. A 600 px table layout with inline styles only (mail clients
 * ignore stylesheets). No colour, name or logo is hard-coded: all come from the resolved brand. Every value is escaped.
 */
export interface WrapEmailInput {
  brand: DocumentBrand;
  bodyHtml: string;
  bodyText: string;
  locale: string | null;
  showLogo: boolean;
}

const PUBLIC_BRAND_ASSET = '/api/v1/public/brands/';

/** An absolute URL for the brand logo: uploaded -> API origin; a portal asset path -> web origin; absolute stays. */
export function absoluteLogoUrl(logoUrl: string): string {
  if (/^https?:\/\//i.test(logoUrl)) return logoUrl;
  const path = logoUrl.startsWith('/') ? logoUrl : `/${logoUrl}`;
  const origin = logoUrl.startsWith(PUBLIC_BRAND_ASSET) ? API_PUBLIC_URL : env.WEB_APP_URL.replace(/\/+$/, '');
  return `${origin}${path}`;
}

function supportLine(brand: DocumentBrand, locale: string | null): string | null {
  const parts = [brand.supportEmail, brand.supportPhone].filter((x): x is string => Boolean(x));
  if (parts.length === 0) return null;
  return `${translatorFor(locale).t('email.needHelp')} ${parts.join(' · ')}`;
}

function footerLines(brand: DocumentBrand, locale: string | null): string[] {
  const lines: string[] = [];
  if (brand.emailFooter) lines.push(brand.emailFooter);
  const support = supportLine(brand, locale);
  if (support) lines.push(support);
  if (brand.poweredBy.visible) lines.push(translatorFor(locale).t('email.poweredBy', { platformName: brand.poweredBy.platformName, interpolation: { escapeValue: false } }));
  return lines;
}

export function wrapEmail(input: WrapEmailInput): { html: string; text: string } {
  const { brand, locale } = input;
  const c = brand.colors;
  const font = `font-family:${escapeHtml(brand.fontFamily)},Arial,sans-serif;`;
  const header = input.showLogo
    ? `<img src="${escapeHtml(absoluteLogoUrl(brand.logoUrl))}" alt="${escapeHtml(brand.name)}" height="32" style="height:32px;border:0;display:block;">`
    : `<span style="${font}font-size:18px;font-weight:600;color:${escapeHtml(c.primaryForeground)};">${escapeHtml(brand.name)}</span>`;
  const lines = footerLines(brand, locale);
  const footerHtml = lines.map((line) => escapeHtml(line).replace(/\r\n|\r|\n/g, '<br>')).join('<br><br>');

  const html = [
    `<!doctype html><html><body style="margin:0;padding:0;background:${escapeHtml(c.background)};">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${escapeHtml(c.background)};"><tr><td align="center" style="padding:16px;">`,
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;">`,
    `<tr><td style="background:${escapeHtml(c.primary)};padding:16px 24px;">${header}</td></tr>`,
    `<tr><td style="background:${escapeHtml(c.surface)};color:${escapeHtml(c.text)};${font}font-size:14px;line-height:1.5;padding:24px;">${input.bodyHtml}</td></tr>`,
    footerHtml
      ? `<tr><td style="color:${escapeHtml(c.textMuted)};${font}font-size:12px;line-height:1.5;padding:16px 24px;">${footerHtml}</td></tr>`
      : '',
    `</table></td></tr></table></body></html>`,
  ].join('\n');

  const text = lines.length > 0 ? [input.bodyText.replace(/\n+$/, ''), '', '--', ...lines, ''].join('\n') : input.bodyText;
  return { html, text };
}

/** T-5601: a reply to the app's own mail goes to the brand's support address, not to the platform's mailbox. */
export const replyToOf = (brand: DocumentBrand): { replyTo?: string } => (brand.supportEmail ? { replyTo: brand.supportEmail } : {});

/** T-2303 D5: the left side of a PDF page footer: `pdfFooter` (one line, 120 chars max) and the Powered by rule. '' when neither. Plain text; the caller escapes. */
export function pdfFooterText(brand: DocumentBrand, locale: string | null): string {
  const oneLine = brand.pdfFooter?.replace(/\s+/g, ' ').trim() ?? '';
  const clipped = oneLine.length > 120 ? `${oneLine.slice(0, 119)}…` : oneLine;
  const powered = brand.poweredBy.visible
    ? translatorFor(locale).t('email.poweredBy', { platformName: brand.poweredBy.platformName, interpolation: { escapeValue: false } })
    : '';
  return [clipped, powered].filter(Boolean).join(' · ');
}
