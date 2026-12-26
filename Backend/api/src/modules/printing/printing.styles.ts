import { generateCssVars } from '@books/theme/core';

import type { DocumentBrand } from '../branding/branding.service.js';

/**
 * T-1407 D2: the stylesheet of a printed purchase document, receipt, payment or voucher. The only colour values come from the brand, through
 * `generateCssVars`, as variables on `:root`; the component CSS below references `var(--color-*)`, the brand
 * radius (`var(--radius)`) and `var(--font-family)` only. There is no colour literal in this folder
 * (HANDOFF section 9.6). No web fonts are fetched: the brand's font family falls back to the system's.
 */
export function brandVariablesCss(brand: DocumentBrand): string {
  // Documents never use dark mode, so the light set stands in for both.
  const vars = generateCssVars({ name: brand.name, logo: '', colors: brand.colors, darkColors: brand.colors, radius: brand.radius, fontFamily: brand.fontFamily });
  return `:root {\n${Object.entries(vars).map(([name, value]) => `  ${name}: ${value};`).join('\n')}\n}`;
}

/** The room for a signature, with the company's picture in it when there is one (T-6510). */
export const signatureCss = (small: boolean): string => `.signature .space { height: ${small ? '34px' : '48px'}; display: flex; justify-content: flex-end; align-items: center; }
.signature .space img { max-height: 100%; max-width: 160px; object-fit: contain; }
.signature .signed { font-size: ${small ? '6.5pt' : '7.5pt'}; color: var(--color-text-muted); }`;

export function documentCss(brand: DocumentBrand, opts: { paper: 'A4' | 'A5'; locale: string }): string {
  const small = opts.paper === 'A5';
  const base = small ? '8pt' : '9pt';
  const devanagari = opts.locale === 'hi' ? "'Noto Sans Devanagari', " : '';
  return `${brandVariablesCss(brand)}
@page { size: ${opts.paper}; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  font-family: ${devanagari}var(--font-family), system-ui, sans-serif;
  font-size: ${base};
  line-height: 1.35;
  color: var(--color-text);
  background: var(--color-surface);
}
.doc { position: relative; }
.head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding-bottom: 8px; border-bottom: 2px solid var(--color-primary); }
.head .company { display: flex; gap: 10px; align-items: flex-start; }
.logo { max-height: ${small ? '40px' : '56px'}; max-width: ${small ? '90px' : '130px'}; object-fit: contain; }
.company-name { font-size: ${small ? '12pt' : '14pt'}; font-weight: 700; color: var(--color-primary); }
.muted { color: var(--color-text-muted); }
.title-block { text-align: right; }
.title { font-size: ${small ? '13pt' : '16pt'}; font-weight: 700; color: var(--color-primary); text-transform: uppercase; letter-spacing: 0.04em; }
.copy { margin-top: 2px; font-size: ${small ? '7pt' : '8pt'}; color: var(--color-text-muted); }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; }
.box { border: 1px solid var(--color-border); border-radius: var(--radius); padding: 6px 8px; background: var(--color-surface); }
.box h3 { margin: 0 0 3px; font-size: ${small ? '7pt' : '8pt'}; text-transform: uppercase; letter-spacing: 0.05em; color: var(--color-text-muted); }
.box .name { font-weight: 600; }
.meta { width: 100%; border-collapse: collapse; }
.meta td { padding: 1px 0; vertical-align: top; }
.meta td:first-child { color: var(--color-text-muted); padding-right: 8px; white-space: nowrap; }
table.lines { width: 100%; border-collapse: collapse; margin-top: 8px; }
table.lines thead { display: table-header-group; }
table.lines tr { page-break-inside: avoid; break-inside: avoid; }
table.lines th { background: var(--color-primary); color: var(--color-primary-foreground); padding: ${small ? '3px' : '4px'}; font-weight: 600; text-align: right; border: 1px solid var(--color-primary); }
table.lines th.left, table.lines td.left { text-align: left; }
table.lines th { white-space: nowrap; }
table.lines td.item { white-space: normal; width: 100%; min-width: ${small ? '90px' : '140px'}; overflow-wrap: anywhere; }
table.lines td { white-space: nowrap; padding: ${small ? '2px 3px' : '3px 4px'}; border: 1px solid var(--color-border); text-align: right; vertical-align: top; }
table.lines tbody tr:nth-child(even) td { background: var(--color-surface-muted); }
.sub { display: block; font-size: ${small ? '6.5pt' : '7.5pt'}; color: var(--color-text-muted); }
.lower { display: grid; grid-template-columns: 1.3fr 1fr; gap: 10px; margin-top: 8px; align-items: start; break-inside: avoid; }
table.totals { width: 100%; border-collapse: collapse; }
table.totals td { padding: 2px 6px; text-align: right; }
table.totals td:first-child { text-align: left; color: var(--color-text-muted); }
table.totals tr.strong td { font-weight: 700; font-size: ${small ? '10pt' : '11pt'}; color: var(--color-primary); border-top: 2px solid var(--color-primary); background: var(--color-primary-subtle); }
table.breakup { width: 100%; border-collapse: collapse; margin-top: 8px; }
table.breakup th { background: var(--color-surface-muted); border: 1px solid var(--color-border); padding: 3px 4px; text-align: right; font-weight: 600; }
table.breakup td { border: 1px solid var(--color-border); padding: 2px 4px; text-align: right; }
.words { margin-top: 8px; padding: 5px 8px; border: 1px solid var(--color-border); border-radius: var(--radius); background: var(--color-surface-muted); break-inside: avoid; }
.words strong { color: var(--color-text); }
.pre { white-space: pre-wrap; overflow-wrap: anywhere; }
.bottom { display: grid; grid-template-columns: 1.3fr 1fr; gap: 10px; margin-top: 8px; break-inside: avoid; }
.signature { text-align: right; padding-top: 6px; }
${signatureCss(small)}
.signature .line { border-top: 1px solid var(--color-border-strong); padding-top: 3px; }
.watermark {
  position: fixed; top: 38%; left: 0; right: 0; text-align: center;
  font-size: ${small ? '56pt' : '84pt'}; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em;
  color: var(--color-danger); opacity: 0.12; transform: rotate(-30deg); pointer-events: none; z-index: 10;
}
table.totals tr.note td { font-size: ${small ? '7pt' : '8pt'}; color: var(--color-text-muted); }
table.lines td.center, table.lines th.center { text-align: center; }
.footer-note { margin-top: 8px; text-align: center; color: var(--color-text-muted); }
.slip-amount { margin-top: 8px; display: flex; justify-content: space-between; align-items: baseline; padding: 6px 8px; border: 1px solid var(--color-border); border-radius: var(--radius); background: var(--color-primary-subtle); }
.slip-amount .value { font-size: ${small ? '12pt' : '15pt'}; font-weight: 700; color: var(--color-primary); }
.signs { display: flex; align-items: flex-end; gap: 24px; margin-top: 16px; break-inside: avoid; }
.signs .signature { flex: 1; min-width: 0; }
.signs .signature.left { text-align: left; }
`;
}
