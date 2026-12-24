import { generateCssVars } from '@books/theme/core';

import { escapeHtml, html, raw, type Raw } from '../../../lib/html.js';
import { pdfFooterText } from '../../branding/branding.email-layout.js';
import type { DocumentBrand } from '../../branding/branding.service.js';

/**
 * T-1702 D5 - the HTML of a report PDF, as pure functions over a resolved model (all text already in the
 * requester's language). The only colour values come from the brand, through `generateCssVars`, as variables on
 * `:root`; the rules below reference `var(--color-*)`, `var(--radius)` and `var(--font-family)` only (HANDOFF 9.6).
 * Every interpolation goes through the escaping `html` tag. No script, no external reference.
 */
export interface ReportPdfModel {
  brand: DocumentBrand;
  locale: string;
  orientation: 'portrait' | 'landscape';
  company: { name: string; addressLines: string[]; gstinLine: string | null };
  title: string;
  period: string | null;
  filters: string[];
  /** T-1711: party block lines and letter paragraphs, between the heading and the table. */
  preamble?: { lines: string[]; paragraphs: string[] };
  columns: { key: string; label: string; align: 'left' | 'right' | 'center'; nowrap?: boolean }[];
  rows: { kind: 'data' | 'group' | 'subtotal' | 'total' | 'note'; depth: number; cells: Record<string, string> }[];
  footnotes: string[];
  footerLeft: string;
  pageLabel: string;
  ofLabel: string;
}

function brandVariablesCss(brand: DocumentBrand): string {
  const vars = generateCssVars({ name: brand.name, logo: '', colors: brand.colors, darkColors: brand.colors, radius: brand.radius, fontFamily: brand.fontFamily });
  return `:root {\n${Object.entries(vars).map(([name, value]) => `  ${name}: ${value};`).join('\n')}\n}`;
}

function css(m: ReportPdfModel): string {
  const devanagari = m.locale === 'hi' ? "'Noto Sans Devanagari', " : '';
  return `${brandVariablesCss(m.brand)}
@page { size: A4 ${m.orientation}; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: ${devanagari}var(--font-family), system-ui, sans-serif; font-size: 8.5pt; line-height: 1.3; color: var(--color-text); background: var(--color-surface); }
.head { padding-bottom: 8px; border-bottom: 2px solid var(--color-primary); margin-bottom: 8px; }
.company-name { font-size: 14pt; font-weight: 700; color: var(--color-primary); }
.muted { color: var(--color-text-muted); }
.title { margin-top: 6px; font-size: 12pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; }
.filters { margin-top: 2px; color: var(--color-text-muted); }
table.report { width: 100%; border-collapse: collapse; }
table.report thead { display: table-header-group; }
table.report tr { page-break-inside: avoid; break-inside: avoid; }
table.report th { background: var(--color-primary); color: var(--color-primary-foreground); padding: 4px 5px; font-weight: 600; border: 1px solid var(--color-primary); white-space: nowrap; }
table.report td { padding: 3px 5px; border-bottom: 1px solid var(--color-border); vertical-align: top; }
table.report td.num { white-space: nowrap; font-variant-numeric: tabular-nums; text-align: right; }
table.report td.center { text-align: center; }
table.report td.text { overflow-wrap: anywhere; }
table.report td.nowrap { white-space: nowrap; overflow-wrap: normal; }
table.report tr.group td { font-weight: 700; background: var(--color-surface-muted); }
table.report tr.subtotal td { font-weight: 700; border-top: 1px solid var(--color-border); }
table.report tr.total td { font-weight: 700; border-top: 2px solid var(--color-primary); border-bottom: 2px solid var(--color-primary); }
table.report tr.note td { color: var(--color-text-muted); font-style: italic; }
.preamble { margin: 6px 0 10px; }
.preamble .party { font-weight: 600; }
.preamble p { margin: 6px 0; font-size: 9.5pt; line-height: 1.5; }
.footnotes { margin-top: 8px; color: var(--color-text-muted); font-size: 7.5pt; }`;
}

const alignClass = (a: 'left' | 'right' | 'center'): string => (a === 'right' ? 'num' : a === 'center' ? 'text center' : 'text');

export function reportPdfHtml(m: ReportPdfModel): string {
  const head = html`<tr>${m.columns.map((c) => html`<th style="text-align:${c.align}">${c.label}</th>`)}</tr>`;
  const body = m.rows.map(
    (row) =>
      html`<tr class="${row.kind}">${m.columns.map((c, index) => {
        const indent = index === 0 && row.depth > 0 ? ` style="padding-left:${5 + Math.min(row.depth, 6) * 10}px"` : '';
        return html`<td class="${alignClass(c.align)}${c.nowrap ? ' nowrap' : ''}" ${raw(indent)}>${row.cells[c.key] ?? ''}</td>`;
      })}</tr>`,
  );
  const doc: Raw = html`<!doctype html>
<html lang="${m.locale}"><head><meta charset="utf-8"><title>${m.title}</title><style>${raw(css(m))}</style></head>
<body>
  <div class="head">
    <div class="company-name">${m.company.name}</div>
    ${m.company.addressLines.map((l) => html`<div class="muted">${l}</div>`)}
    ${m.company.gstinLine ? html`<div class="muted">${m.company.gstinLine}</div>` : ''}
    <div class="title">${m.title}</div>
    ${m.period ? html`<div>${m.period}</div>` : ''}
    ${m.filters.length > 0 ? html`<div class="filters">${m.filters.join('  |  ')}</div>` : ''}
  </div>
  ${m.preamble && (m.preamble.lines.length > 0 || m.preamble.paragraphs.length > 0)
    ? html`<div class="preamble">${m.preamble.lines.map((l, i) => html`<div class="${i === 0 ? 'party' : 'muted'}">${l}</div>`)}${m.preamble.paragraphs.map((p) => html`<p>${p}</p>`)}</div>`
    : ''}
  <table class="report"><thead>${head}</thead><tbody>${body}</tbody></table>
  ${m.footnotes.length > 0 ? html`<div class="footnotes">${m.footnotes.map((f) => html`<div>${f}</div>`)}</div>` : ''}
</body></html>`;
  return doc.value;
}

/** The footer Chromium repeats on every page; it fills `.pageNumber` and `.totalPages`. The colour is the brand's. */
export function reportPdfFooter(m: ReportPdfModel): string {
  const color = escapeHtml(m.brand.colors.textMuted);
  return `<div style="width:100%;font-family:system-ui,sans-serif;font-size:7px;color:${color};padding:0 12mm;display:flex;justify-content:space-between;"><span>${escapeHtml([m.footerLeft, pdfFooterText(m.brand, m.locale)].filter(Boolean).join(' · '))}</span><span>${escapeHtml(m.pageLabel)} <span class="pageNumber"></span> ${escapeHtml(m.ofLabel)} <span class="totalPages"></span></span></div>`;
}
