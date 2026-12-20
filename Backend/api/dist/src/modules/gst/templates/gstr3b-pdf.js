import { generateCssVars } from '@books/theme/core';
import { formatAmount } from '../../../lib/format.js';
import { escapeHtml, html, raw } from '../../../lib/html.js';
function brandVariablesCss(brand) {
    const vars = generateCssVars({ name: brand.name, logo: '', colors: brand.colors, darkColors: brand.colors, radius: brand.radius, fontFamily: brand.fontFamily });
    return `:root {\n${Object.entries(vars).map(([name, value]) => `  ${name}: ${value};`).join('\n')}\n}`;
}
function css(m) {
    return `${brandVariablesCss(m.brand)}
@page { size: A4 portrait; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: var(--font-family), system-ui, sans-serif; font-size: 8.5pt; line-height: 1.3; color: var(--color-text); background: var(--color-surface); }
.head { padding-bottom: 8px; border-bottom: 2px solid var(--color-primary); margin-bottom: 8px; }
.company-name { font-size: 14pt; font-weight: 700; color: var(--color-primary); }
.muted { color: var(--color-text-muted); }
.title { margin-top: 6px; font-size: 12pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; }
h2 { font-size: 10pt; margin: 12px 0 4px; color: var(--color-primary); break-after: avoid; }
.note { color: var(--color-text-muted); font-size: 7.5pt; margin: 0 0 3px; }
table.t { width: 100%; border-collapse: collapse; margin-bottom: 4px; }
table.t thead { display: table-header-group; }
table.t tr { page-break-inside: avoid; break-inside: avoid; }
table.t th { background: var(--color-primary); color: var(--color-primary-foreground); padding: 4px 5px; font-weight: 600; border: 1px solid var(--color-primary); }
table.t td { padding: 3px 5px; border-bottom: 1px solid var(--color-border); vertical-align: top; }
table.t td.num, table.t th.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
table.t tr.group td { font-weight: 700; background: var(--color-surface-muted); }
table.t tr.total td { font-weight: 700; border-top: 2px solid var(--color-primary); border-bottom: 2px solid var(--color-primary); }
table.t tr.note td { color: var(--color-text-muted); font-style: italic; }`;
}
function tableHtml(t) {
    return html `<h2>${t.title}</h2>
${t.note ? html `<p class="note">${t.note}</p>` : ''}
<table class="t"><thead><tr>${t.columns.map((c) => html `<th class="${c.kind === 'money' ? 'num' : ''}">${c.label}</th>`)}</tr></thead>
<tbody>${t.rows.map((row) => html `<tr class="${row.kind ?? 'data'}">${t.columns.map((c, i) => {
        const v = row.cells[i] ?? '';
        const text = c.kind === 'money' && v !== '' && /^-?\d+(\.\d+)?$/.test(v) ? formatAmount(v) : v;
        return html `<td class="${c.kind === 'money' ? 'num' : ''}">${text}</td>`;
    })}</tr>`)}</tbody></table>`;
}
export function gstr3bPdfHtml(m) {
    const doc = html `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${m.title}</title><style>${raw(css(m))}</style></head>
<body>
  <div class="head">
    <div class="company-name">${m.company.name}</div>
    <div class="muted">GSTIN ${m.company.gstin}</div>
    <div class="title">${m.title}</div>
    <div>${m.periodLine}</div>
    <div class="muted">${m.basisLine}</div>
  </div>
  ${m.tables.map(tableHtml)}
</body></html>`;
    return doc.value;
}
/** The footer Chromium repeats on every page; it fills `.pageNumber` and `.totalPages`. The colour is the brand's. */
export function gstr3bPdfFooter(m) {
    const color = escapeHtml(m.brand.colors.textMuted);
    return `<div style="width:100%;font-family:system-ui,sans-serif;font-size:7px;color:${color};padding:0 12mm;display:flex;justify-content:space-between;"><span>${escapeHtml(m.footerLeft)}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`;
}
//# sourceMappingURL=gstr3b-pdf.js.map