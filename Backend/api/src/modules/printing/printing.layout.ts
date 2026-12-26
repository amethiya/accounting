import type { TFunction } from 'i18next';

import { documentCss } from './printing.styles.js';
import { escapeHtml, html, raw, type Raw } from '../../lib/html.js';
import type { PdfOptions } from '../../lib/pdf.js';
import { pdfFooterText } from '../branding/branding.email-layout.js';
import type { DocumentBrand } from '../branding/branding.service.js';

/** The frame every printed purchase document, receipt, payment and voucher shares: page, letterhead, margins, footer. */
export interface PrintedPage {
  t: TFunction;
  locale: string;
  brand: DocumentBrand;
  paper: 'A4' | 'A5';
  title: string;
  watermark: string | null;
  logoDataUri: string | null;
}

export interface PrintedSender {
  name: string;
  addressLines: string[];
  gstin: string | null;
  stateText: string | null;
  pan: string | null;
  phone: string | null;
  email: string | null;
}

export function letterheadHtml(m: PrintedPage, from: PrintedSender): Raw {
  const { t } = m;
  return html`<div class="head">
    <div class="company">
      ${m.logoDataUri ? html`<img class="logo" alt="" src="${m.logoDataUri}">` : ''}
      <div>
        <div class="muted">${t('label.from')}</div>
        <div class="company-name">${from.name}</div>
        ${from.addressLines.map((l) => html`<div class="muted">${l}</div>`)}
        ${from.stateText ? html`<div class="muted">${t('label.state')}: ${from.stateText}</div>` : ''}
        ${from.gstin ? html`<div>${t('label.gstin')}: ${from.gstin}</div>` : ''}
        ${from.pan ? html`<div>${t('label.pan')}: ${from.pan}</div>` : ''}
        ${from.phone ? html`<div class="muted">${t('label.phone')}: ${from.phone}</div>` : ''}
        ${from.email ? html`<div class="muted">${t('label.email')}: ${from.email}</div>` : ''}
      </div>
    </div>
    <div class="title-block"><div class="title">${m.title}</div></div>
  </div>`;
}

export const metaHtml = (rows: Array<{ label: string; value: string }>): Raw =>
  html`<table class="meta"><tbody>${rows.map((r) => html`<tr><td>${r.label}</td><td>${r.value}</td></tr>`)}</tbody></table>`;

export function pageHtml(m: PrintedPage, body: Raw): string {
  return html`<!doctype html>
<html lang="${m.locale}">
<head>
<meta charset="utf-8">
<title>${m.title}</title>
<style>${raw(documentCss(m.brand, { paper: m.paper, locale: m.locale }))}</style>
</head>
<body>
${m.watermark ? html`<div class="watermark">${m.watermark}</div>` : ''}
<div class="doc">
${body}
</div>
</body>
</html>`.value;
}

/** Chromium's footer: "Page x of y". The footer cannot read the page's stylesheet, so the muted text colour is passed in. */
export function pageFooter(m: Pick<PrintedPage, 'paper' | 'brand' | 'locale' | 't'>): string {
  const size = m.paper === 'A5' ? '7px' : '8px';
  const color = escapeHtml(m.brand.colors.textMuted);
  const left = pdfFooterText(m.brand, m.locale);
  const pager = `${escapeHtml(m.t('page.page'))} <span class="pageNumber"></span> ${escapeHtml(m.t('page.of'))} <span class="totalPages"></span>`;
  if (!left) return `<div style="width:100%;font-family:system-ui,sans-serif;font-size:${size};text-align:center;color:${color};padding:0 12mm;">${pager}</div>`;
  return `<div style="width:100%;font-family:system-ui,sans-serif;font-size:${size};color:${color};padding:0 12mm;display:flex;justify-content:space-between;"><span>${escapeHtml(left)}</span><span>${pager}</span></div>`;
}

export function pageOptions(m: Pick<PrintedPage, 'paper' | 'brand' | 'locale' | 't'>): Pick<PdfOptions, 'format' | 'margin' | 'footerTemplate'> {
  const margin = m.paper === 'A5' ? '8mm' : '12mm';
  return { format: m.paper, margin: { top: margin, right: margin, bottom: '16mm', left: margin }, footerTemplate: pageFooter(m) };
}
