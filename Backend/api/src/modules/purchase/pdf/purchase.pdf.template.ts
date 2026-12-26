import type { PdfParty, PurchasePdfModel } from './purchase.pdf.model.js';
import { purchasePdfCss } from './purchase.pdf.styles.js';
import { html, raw, escapeHtml, type Raw } from '../../../lib/html.js';
import { pdfFooterText } from '../../branding/branding.email-layout.js';

/**
 * T-1407 D1/D3: the HTML of a purchase order or debit note, as pure functions over the print model. Every
 * interpolation goes through the escaping `html` tag (`lib/html.ts`); `raw` is used only for the generated
 * stylesheet. The HTML carries no script and no external reference.
 */
function party(p: PdfParty, t: PurchasePdfModel['t'], showUnregistered: boolean): Raw {
  return html`<div class="name">${p.name}</div>
    ${p.addressLines.map((l) => html`<div>${l}</div>`)}
    ${p.stateText ? html`<div>${t('label.state')}: ${p.stateText}</div>` : ''}
    ${p.gstin !== null ? html`<div>${t('label.gstin')}: ${p.gstin}</div>` : showUnregistered ? html`<div>${t('label.gstin')}: ${t('label.unregistered')}</div>` : ''}
    ${p.pan ? html`<div>${t('label.pan')}: ${p.pan}</div>` : ''}
    ${p.phone ? html`<div>${t('label.phone')}: ${p.phone}</div>` : ''}
    ${p.email ? html`<div>${t('label.email')}: ${p.email}</div>` : ''}`;
}

function linesTable(m: PurchasePdfModel): Raw {
  const { t } = m;
  const intra = m.regime === 'intra';
  const head = html`<tr>
    <th class="left">${t('table.serial')}</th>
    <th class="left">${t('table.item')}</th>
    <th>${t('table.hsn')}</th>
    <th>${t('table.quantity')}</th>
    <th>${t('table.unit')}</th>
    <th>${t('table.rate')}</th>
    <th>${t('table.discount')}</th>
    <th>${t('table.taxable')}</th>
    <th>${t('table.gstRate')}</th>
    <th>${m.firstTaxLabel}</th>
    ${intra ? html`<th>${m.halfTaxLabel}</th>` : ''}
    ${m.showCess ? html`<th>${t('table.cess')}</th>` : ''}
    ${m.showReverseCharge ? html`<th class="center">${t('table.reverseCharge')}</th>` : ''}
    <th>${t('table.total')}</th>
  </tr>`;
  const body = m.lines.map(
    (l) => html`<tr>
      <td class="left">${l.serial}</td>
      <td class="left item">${l.item}${l.description ? html`<span class="sub pre">${l.description}</span>` : ''}</td>
      <td>${l.hsn}</td>
      <td>${l.quantity}${l.free ? html`<span class="sub">${l.free}</span>` : ''}</td>
      <td>${l.unit}${l.holds ? html`<span class="sub">${l.holds}</span>` : ''}</td>
      <td>${l.rate}</td>
      <td>${l.discount}</td>
      <td>${l.taxable}</td>
      <td>${l.gstRate}</td>
      <td>${l.first.amount}<span class="sub">${l.first.rate}</span></td>
      ${l.half ? html`<td>${l.half.amount}<span class="sub">${l.half.rate}</span></td>` : ''}
      ${m.showCess ? html`<td>${l.cess}</td>` : ''}
      ${m.showReverseCharge ? html`<td class="center">${l.reverseCharge ? t('label.yes') : ''}</td>` : ''}
      <td>${l.total}</td>
    </tr>`,
  );
  return html`<table class="lines"><thead>${head}</thead><tbody>${body}</tbody></table>`;
}

/** The whole document. */
export function purchasePdfHtml(m: PurchasePdfModel): string {
  const { t } = m;
  const doc = html`<!doctype html>
<html lang="${m.locale}">
<head>
<meta charset="utf-8">
<title>${m.title}</title>
<style>${raw(purchasePdfCss(m.brand, { paper: m.paper, locale: m.locale }))}</style>
</head>
<body>
${m.watermark ? html`<div class="watermark">${m.watermark}</div>` : ''}
<div class="doc">
  <div class="head">
    <div class="company">
      ${m.logoDataUri ? html`<img class="logo" alt="" src="${m.logoDataUri}">` : ''}
      <div>
        <div class="muted">${t('label.from')}</div>
        <div class="company-name">${m.from.name}</div>
        ${m.from.addressLines.map((l) => html`<div class="muted">${l}</div>`)}
        ${m.from.stateText ? html`<div class="muted">${t('label.state')}: ${m.from.stateText}</div>` : ''}
        ${m.from.gstin ? html`<div>${t('label.gstin')}: ${m.from.gstin}</div>` : ''}
        ${m.from.pan ? html`<div>${t('label.pan')}: ${m.from.pan}</div>` : ''}
        ${m.from.phone ? html`<div class="muted">${t('label.phone')}: ${m.from.phone}</div>` : ''}
        ${m.from.email ? html`<div class="muted">${t('label.email')}: ${m.from.email}</div>` : ''}
      </div>
    </div>
    <div class="title-block"><div class="title">${m.title}</div></div>
  </div>

  <div class="grid">
    <div class="box">
      <table class="meta"><tbody>${m.meta.map((r) => html`<tr><td>${r.label}</td><td>${r.value}</td></tr>`)}</tbody></table>
    </div>
    <div class="box">
      <h3>${t('label.to')}</h3>
      ${party(m.to, t, true)}
    </div>
  </div>

  ${linesTable(m)}

  <div class="lower">
    <div></div>
    <table class="totals"><tbody>${m.totals.map((r) => html`<tr class="${r.strong ? 'strong' : r.note ? 'note' : ''}"><td>${r.label}</td><td>${r.value}</td></tr>`)}</tbody></table>
  </div>

  <div class="words"><strong>${t('amountInWords')}:</strong> ${m.amountInWords}</div>

  ${m.notes ? html`<div class="box" style="margin-top:8px"><h3>${t('notes')}</h3><div class="pre">${m.notes}</div></div>` : ''}

  <div class="bottom">
    <div>
      ${m.terms ? html`<div class="box"><h3>${t('terms')}</h3><div class="pre">${m.terms}</div></div>` : ''}
    </div>
    ${m.signature
      ? html`<div class="signature"><div>${m.signature.forCompany}</div><div class="space"></div><div class="line">${m.signature.label}</div></div>`
      : '<div></div>'}
  </div>
  ${m.footer ? html`<div class="footer-note pre">${m.footer}</div>` : ''}
</div>
</body>
</html>`;
  return doc.value;
}

/** Chromium's footer: "Page x of y". The footer cannot read the page's stylesheet, so the muted text colour is passed in. */
export function purchasePdfFooter(m: PurchasePdfModel): string {
  const size = m.paper === 'A5' ? '7px' : '8px';
  const color = escapeHtml(m.brand.colors.textMuted);
  const left = pdfFooterText(m.brand, m.locale);
  const pager = `${escapeHtml(m.t('page.page'))} <span class="pageNumber"></span> ${escapeHtml(m.t('page.of'))} <span class="totalPages"></span>`;
  if (!left) return `<div style="width:100%;font-family:system-ui,sans-serif;font-size:${size};text-align:center;color:${color};padding:0 12mm;">${pager}</div>`;
  return `<div style="width:100%;font-family:system-ui,sans-serif;font-size:${size};color:${color};padding:0 12mm;display:flex;justify-content:space-between;"><span>${escapeHtml(left)}</span><span>${pager}</span></div>`;
}
