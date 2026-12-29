import type { PdfModel, PdfParty } from './sales.pdf.model.js';
import { salesPdfCss } from './sales.pdf.styles.js';
import { html, raw, escapeHtml, type Raw } from '../../../lib/html.js';
import { pdfFooterText } from '../../branding/branding.email-layout.js';
import { signatureHtml } from '../../printing/printing.signature.js';

/**
 * T-1307 D6: the HTML of a sales document, as pure functions over the print model. Every interpolation goes
 * through the escaping `html` tag (`lib/html.ts`); `raw` is used only for the generated stylesheet. The HTML
 * carries no script and no external reference.
 */
export function party(p: PdfParty, t: PdfModel['t']): Raw {
  return html`<div class="name">${p.name}</div>
    ${p.addressLines.map((l) => html`<div>${l}</div>`)}
    ${p.stateText ? html`<div>${t('label.state')}: ${p.stateText}</div>` : ''}
    ${p.gstin !== null ? html`<div>${t('label.gstin')}: ${p.gstin}</div>` : ''}
    ${p.pan ? html`<div>${t('label.pan')}: ${p.pan}</div>` : ''}
    ${p.phone ? html`<div>${t('label.phone')}: ${p.phone}</div>` : ''}
    ${p.email ? html`<div>${t('label.email')}: ${p.email}</div>` : ''}`;
}

/** What every printed sales page shares, whatever is on it. */
export type PdfPage = Pick<PdfModel, 'brand' | 'paper' | 'locale' | 'layout' | 'textSize' | 'title' | 'titleNote' | 'copyLabel' | 'watermark' | 'logoDataUri' | 'supplier'>;

/** The company on one side, the kind of document on the other. */
export function documentHead(m: PdfPage, t: PdfModel['t']): Raw {
  return html`<div class="head">
    <div class="company">
      ${m.logoDataUri ? html`<img class="logo" alt="" src="${m.logoDataUri}">` : ''}
      <div>
        <div class="company-name">${m.supplier.name}</div>
        ${m.supplier.addressLines.map((l) => html`<div class="muted">${l}</div>`)}
        ${m.supplier.stateText ? html`<div class="muted">${t('label.state')}: ${m.supplier.stateText}</div>` : ''}
        ${m.supplier.gstin ? html`<div>${t('label.gstin')}: ${m.supplier.gstin}</div>` : ''}
        ${m.supplier.pan ? html`<div>${t('label.pan')}: ${m.supplier.pan}</div>` : ''}
        ${m.supplier.phone ? html`<div class="muted">${t('label.phone')}: ${m.supplier.phone}</div>` : ''}
        ${m.supplier.email ? html`<div class="muted">${t('label.email')}: ${m.supplier.email}</div>` : ''}
      </div>
    </div>
    <div class="title-block">
      <div class="title">${m.title}</div>
      ${m.titleNote ? html`<div class="copy">${m.titleNote}</div>` : ''}
      ${m.copyLabel ? html`<div class="copy">${m.copyLabel}</div>` : ''}
    </div>
  </div>`;
}

/** Where the goods go, when that is not the billing address. */
export function shipToBox(m: PdfModel): Raw | string {
  const { t } = m;
  return m.shipTo
    ? html`<div class="grid"><div class="box">
        <h3>${t('label.shipTo')}</h3>
        ${m.shipTo.name ? html`<div class="name">${m.shipTo.name}</div>` : ''}
        ${m.shipTo.addressLines.map((l) => html`<div>${l}</div>`)}
        ${m.shipTo.stateText ? html`<div>${t('label.state')}: ${m.shipTo.stateText}</div>` : ''}
      </div></div>`
    : '';
}

/** The page around `body`: the stylesheet, the layout chosen in the designer and the watermark. */
export function documentPage(m: PdfPage, body: Raw): string {
  return html`<!doctype html>
<html lang="${m.locale}">
<head>
<meta charset="utf-8">
<title>${m.title}</title>
<style>${raw(salesPdfCss(m.brand, m))}</style>
</head>
<body class="layout-${m.layout}">
${m.watermark ? html`<div class="watermark">${m.watermark}</div>` : ''}
<div class="doc">
${body}
</div>
</body>
</html>`.value;
}

function linesTable(m: PdfModel): Raw {
  const { t } = m;
  const intra = m.regime === 'intra';
  const head = html`<tr>
    <th class="left">${t('table.serial')}</th>
    <th class="left">${t('table.item')}</th>
    <th>${t('table.hsn')}</th>
    <th>${t('table.quantity')}</th>
    <th>${t('table.unit')}</th>
    <th>${t('table.rate')}</th>
    ${m.showDiscount ? html`<th>${t('table.discount')}</th>` : ''}
    <th>${t('table.taxable')}</th>
    <th>${t('table.gstRate')}</th>
    <th>${m.firstTaxLabel}</th>
    ${intra ? html`<th>${m.halfTaxLabel}</th>` : ''}
    ${m.showCess ? html`<th>${t('table.cess')}</th>` : ''}
    <th>${t('table.total')}</th>
  </tr>`;
  const body = m.lines.map(
    (l) => html`<tr>
      <td class="left">${l.serial}</td>
      <td class="left item">${l.item}${l.description ? html`<span class="sub pre">${l.description}</span>` : ''}${l.lotsText ? html`<span class="sub">${l.lotsText}</span>` : ''}</td>
      <td>${l.hsn}</td>
      <td>${l.quantity}${l.free ? html`<span class="sub">${l.free}</span>` : ''}</td>
      <td>${l.unit}${l.holds ? html`<span class="sub">${l.holds}</span>` : ''}</td>
      <td>${l.rate}</td>
      ${m.showDiscount ? html`<td>${l.discount}</td>` : ''}
      <td>${l.taxable}</td>
      <td>${l.gstRate}</td>
      <td>${l.first.amount}<span class="sub">${l.first.rate}</span></td>
      ${l.half ? html`<td>${l.half.amount}<span class="sub">${l.half.rate}</span></td>` : ''}
      ${m.showCess ? html`<td>${l.cess}</td>` : ''}
      <td>${l.total}</td>
    </tr>`,
  );
  return html`<table class="lines"><thead>${head}</thead><tbody>${body}</tbody></table>`;
}

function breakupTable(m: PdfModel): Raw {
  const { t } = m;
  const intra = m.regime === 'intra';
  return html`<table class="breakup">
    <thead><tr>
      <th>${t('breakup.rate')}</th><th>${t('breakup.taxable')}</th><th>${m.firstTaxLabel}</th>
      ${intra ? html`<th>${m.halfTaxLabel}</th>` : ''}
      ${m.showCess ? html`<th>${t('table.cess')}</th>` : ''}
      <th>${t('breakup.totalTax')}</th>
    </tr></thead>
    <tbody>${(m.breakup ?? []).map(
      (b) => html`<tr><td>${b.rate}</td><td>${b.taxable}</td><td>${b.first}</td>
        ${b.half !== null ? html`<td>${b.half}</td>` : ''}
        ${m.showCess ? html`<td>${b.cess}</td>` : ''}
        <td>${b.totalTax}</td></tr>`,
    )}</tbody>
  </table>`;
}

/** The whole document. */
export function salesPdfHtml(m: PdfModel): string {
  const { t } = m;
  return documentPage(m, html`
  ${documentHead(m, t)}

  <div class="grid">
    <div class="box">
      <table class="meta"><tbody>${m.meta.map((r) => html`<tr><td>${r.label}</td><td>${r.value}</td></tr>`)}</tbody></table>
    </div>
    <div class="box">
      <h3>${t('label.billTo')}</h3>
      ${party(m.customer, t)}
      ${m.customer.gstin === null ? html`<div>${t('label.gstin')}: ${t('label.unregistered')}</div>` : ''}
    </div>
  </div>
  ${shipToBox(m)}
  ${m.einvoice
    ? html`<div class="box gap einvoice">
        ${m.einvoice.qr ? html`<img class="qr" alt="" src="${m.einvoice.qr}">` : ''}
        <div>
          <h3>${t('einvoice.title')}</h3>
          ${m.einvoice.note ? html`<div class="practice">${m.einvoice.note}</div>` : ''}
          ${m.einvoice.rows.map((r) => html`<div><span class="muted">${r.label}:</span> <span class="long">${r.value}</span></div>`)}
        </div>
      </div>`
    : ''}

  ${linesTable(m)}

  <div class="lower">
    <div>${m.breakup ? breakupTable(m) : ''}</div>
    <table class="totals"><tbody>${m.totals.map((r) => html`<tr class="${r.strong ? 'strong' : ''}"><td>${r.label}</td><td>${r.value}</td></tr>`)}</tbody></table>
  </div>

  ${m.amountInWords ? html`<div class="words"><strong>${t('amountInWords')}:</strong> ${m.amountInWords}</div>` : ''}

  ${m.notes ? html`<div class="box gap"><h3>${t('notes')}</h3><div class="pre">${m.notes}</div></div>` : ''}

  <div class="bottom">
    <div>
      ${m.terms ? html`<div class="box"><h3>${t('terms')}</h3><div class="pre">${m.terms}</div></div>` : ''}
      ${m.bank
        ? html`<div class="box gap"><h3>${t('bank.title')}</h3><table class="meta"><tbody>${m.bank.map((r) => html`<tr><td>${r.label}</td><td>${r.value}</td></tr>`)}</tbody></table></div>`
        : ''}
      ${m.scanToPay
        ? html`<div class="box gap scan-to-pay">
            <img class="qr" alt="" src="${m.scanToPay.qr}">
            <div>
              <h3>${t('scanToPay.title')}</h3>
              <div class="amount">${m.scanToPay.amount}</div>
              <div>${t('scanToPay.hint')}</div>
              <div class="muted">${t('scanToPay.upiId')}: ${m.scanToPay.upiId}</div>
            </div>
          </div>`
        : ''}
    </div>
    ${m.signature
      ? signatureHtml(m.signature)
      : ''}
  </div>
  ${m.footer ? html`<div class="footer-note pre">${m.footer}</div>` : ''}
`);
}

/** Chromium's footer: "Page x of y" (it fills the two spans). The footer cannot read the page's stylesheet, so the muted text colour is passed in. */
export function salesPdfFooter(m: Pick<PdfModel, 'paper' | 'brand' | 'locale' | 't'>): string {
  const size = m.paper === 'A5' ? '7px' : '8px';
  const color = escapeHtml(m.brand.colors.textMuted);
  const left = pdfFooterText(m.brand, m.locale);
  const pager = `${escapeHtml(m.t('page.page'))} <span class="pageNumber"></span> ${escapeHtml(m.t('page.of'))} <span class="totalPages"></span>`;
  if (!left) return `<div style="width:100%;font-family:system-ui,sans-serif;font-size:${size};text-align:center;color:${color};padding:0 12mm;">${pager}</div>`;
  return `<div style="width:100%;font-family:system-ui,sans-serif;font-size:${size};color:${color};padding:0 12mm;display:flex;justify-content:space-between;"><span>${escapeHtml(left)}</span><span>${pager}</span></div>`;
}
