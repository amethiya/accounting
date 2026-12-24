import { boxCount, type PackingListView } from '@books/shared';
import { Decimal } from 'decimal.js';

import type { PdfModel } from './sales.pdf.model.js';
import { documentHead, documentPage, party, shipToBox } from './sales.pdf.template.js';
import { formatQuantity } from '../../../lib/format.js';
import { html } from '../../../lib/html.js';

/**
 * The packing list on paper: the same letterhead, layout and colours as the invoice, and the boxes instead of the
 * amounts. It never shows a price, because it travels with the goods.
 */
const measure = (v: string | null): string => (v === null ? '' : formatQuantity(v));

export function packingListHtml(m: PdfModel, list: PackingListView): string {
  const { t } = m;
  const lines = new Map(list.lines.map((l) => [l.lineId, l]));
  const { totals } = list;
  const unpacked = list.lines.filter((l) => new Decimal(l.remaining).gt(0));
  const page = { ...m, title: t('packing.title'), titleNote: null, copyLabel: null };

  const rows = list.boxes.flatMap((b) => {
    const count = boxCount(b);
    const span = b.items.length;
    return b.items.map((item, i) => {
      const line = lines.get(item.lineId);
      const size = [b.lengthCm, b.widthCm, b.heightCm].every((v) => v !== null) ? [b.lengthCm, b.widthCm, b.heightCm].map(measure).join(' × ') : '';
      return html`<tr>
        ${i === 0
          ? html`<td class="left" rowspan="${span}">${b.boxFrom === b.boxTo ? b.boxFrom : `${b.boxFrom} - ${b.boxTo}`}${b.marks ? html`<span class="sub">${t('packing.marks')}: ${b.marks}</span>` : ''}</td>
              <td class="left" rowspan="${span}">${count} × ${t(`packing.type.${b.packageType}`)}</td>`
          : ''}
        <td class="left item">${line?.itemName ?? ''}${line?.description ? html`<span class="sub pre">${line.description}</span>` : ''}</td>
        <td>${measure(item.quantity)} ${line?.unit ?? ''}</td>
        <td>${measure(new Decimal(item.quantity).times(count).toString())} ${line?.unit ?? ''}</td>
        ${i === 0
          ? html`<td rowspan="${span}">${size}</td>
              <td rowspan="${span}">${measure(b.netWeightKg)}</td>
              <td rowspan="${span}">${measure(b.grossWeightKg)}</td>`
          : ''}
      </tr>`;
    });
  });

  const total = (label: string, value: string, unit = '') => html`<tr><td>${label}</td><td>${value}${unit ? ` ${unit}` : ''}</td></tr>`;
  return documentPage(
    page,
    html`${documentHead(page, t)}
  <div class="grid">
    <div class="box"><table class="meta"><tbody>${m.meta.map((r) => html`<tr><td>${r.label}</td><td>${r.value}</td></tr>`)}</tbody></table></div>
    <div class="box"><h3>${t('label.billTo')}</h3>${party(m.customer, t)}</div>
  </div>
  ${shipToBox(m)}
  <table class="lines plain">
    <thead><tr>
      <th class="left">${t('packing.boxes')}</th><th class="left">${t('packing.package')}</th><th class="left">${t('packing.contents')}</th>
      <th>${t('packing.quantityPerBox')}</th><th>${t('packing.totalQuantity')}</th><th>${t('packing.size')}</th><th>${t('packing.netWeight')}</th><th>${t('packing.grossWeight')}</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="lower">
    <div>${unpacked.length > 0
      ? html`<div class="box"><h3>${t('packing.notPacked')}</h3>${unpacked.map((l) => html`<div>${l.itemName}: ${measure(l.remaining)} ${l.unit}</div>`)}</div>`
      : ''}</div>
    <table class="totals"><tbody>
      <tr class="strong"><td>${t('packing.totalBoxes')}</td><td>${totals.boxes}</td></tr>
      ${total(t('packing.totalNet'), measure(totals.netWeightKg), t('packing.kg'))}
      ${total(t('packing.totalGross'), measure(totals.grossWeightKg), t('packing.kg'))}
      ${total(t('packing.volume'), measure(totals.volumeCbm), t('packing.cbm'))}
    </tbody></table>
  </div>
  ${list.notes ? html`<div class="box gap"><h3>${t('notes')}</h3><div class="pre">${list.notes}</div></div>` : ''}
  <div class="bottom"><div></div>
    ${m.signature ? html`<div class="signature"><div>${m.signature.forCompany}</div><div class="space"></div><div class="line">${m.signature.label}</div></div>` : ''}
  </div>`,
  );
}
