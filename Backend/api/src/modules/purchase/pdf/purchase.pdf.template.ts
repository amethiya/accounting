import type { PdfParty, PurchasePdfModel } from './purchase.pdf.model.js';
import { html, type Raw } from '../../../lib/html.js';
import { letterheadHtml, metaHtml, pageHtml } from '../../printing/printing.layout.js';
import { signatureHtml } from '../../printing/printing.signature.js';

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
  return pageHtml(m, html`${letterheadHtml(m, m.from)}

  <div class="grid">
    <div class="box">
      ${metaHtml(m.meta)}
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
      ? signatureHtml(m.signature)
      : html`<div></div>`}
  </div>
  ${m.footer ? html`<div class="footer-note pre">${m.footer}</div>` : ''}`);
}
