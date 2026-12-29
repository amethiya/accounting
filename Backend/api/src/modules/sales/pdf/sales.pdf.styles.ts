import type { PrintTextSize } from '@books/shared';
import { generateCssVars } from '@books/theme/core';

import type { DocumentBrand } from '../../branding/branding.service.js';
import { signatureCss } from '../../printing/printing.styles.js';

/**
 * T-1307 D4: the stylesheet of a sales document. The only colour values come from the brand, through
 * `generateCssVars`, as variables on `:root`; the component CSS below references `var(--color-*)`, the brand
 * radius (`var(--radius)`) and `var(--font-family)` only. There is no colour literal in this folder
 * (HANDOFF section 9.6). No web fonts are fetched: the brand's font family falls back to the system's.
 */
export function brandVariablesCss(brand: DocumentBrand): string {
  // Documents never use dark mode, so the light set stands in for both.
  const vars = generateCssVars({ name: brand.name, logo: '', colors: brand.colors, darkColors: brand.colors, radius: brand.radius, fontFamily: brand.fontFamily });
  return `:root {\n${Object.entries(vars).map(([name, value]) => `  ${name}: ${value};`).join('\n')}\n}`;
}

/**
 * The four layouts of the invoice designer. `classic` is the stylesheet below as it stands; the others only restyle
 * the same parts, so every document prints the same facts in every layout.
 */
const LAYOUT_CSS = `
.layout-banner .head { background: var(--color-primary); color: var(--color-primary-foreground); border: 0; border-radius: var(--radius); padding: 12px 14px; }
.layout-banner .head .company-name, .layout-banner .head .title, .layout-banner .head .muted, .layout-banner .head .copy { color: var(--color-primary-foreground); }
.layout-banner .logo { background: var(--color-surface); border-radius: var(--radius); padding: 4px; }
.layout-banner .box { border-color: transparent; background: var(--color-surface-muted); }
.layout-banner table.lines th { background: var(--color-primary-subtle); color: var(--color-primary); border-color: var(--color-border); border-top: 0; border-left: 0; border-right: 0; }
.layout-banner table.lines td { border-left: 0; border-right: 0; }
.layout-banner table.lines tbody tr:nth-child(even) td { background: transparent; }
.layout-banner table.totals tr.strong td { background: var(--color-primary); color: var(--color-primary-foreground); }

.layout-boxed .doc { border: 1px solid var(--color-text); }
.layout-boxed .head { flex-direction: column-reverse; align-items: center; gap: 4px; padding: 6px; border-bottom: 1px solid var(--color-text); text-align: center; }
.layout-boxed .head .company { align-items: center; }
.layout-boxed .title-block { text-align: center; }
.layout-boxed .title { font-size: 1.2em; }
.layout-boxed .copy { max-width: none; margin-left: 0; }
.layout-boxed .grid { gap: 0; margin-top: 0; border-bottom: 1px solid var(--color-text); }
.layout-boxed .grid .box + .box { border-left: 1px solid var(--color-text); }
.layout-boxed .box, .layout-boxed .words { border: 0; border-radius: 0; background: transparent; }
.layout-boxed .gap { margin-top: 0; }
.layout-boxed table.lines { margin-top: 0; }
.layout-boxed table.lines th { background: var(--color-surface-muted); color: var(--color-text); }
.layout-boxed table.lines th, .layout-boxed table.lines td { border-color: var(--color-text); }
.layout-boxed table.lines tr > :first-child { border-left: 0; }
.layout-boxed table.lines tr > :last-child { border-right: 0; }
.layout-boxed table.lines thead th { border-top: 0; }
.layout-boxed table.lines tbody tr:nth-child(even) td { background: transparent; }
.layout-boxed .lower { padding: 0 6px 6px; }
.layout-boxed .words { margin-top: 0; border-top: 1px solid var(--color-text); }
.layout-boxed .bottom { margin-top: 0; padding: 0 6px 6px 0; border-top: 1px solid var(--color-text); }
.layout-boxed .footer-note { margin-top: 0; padding: 4px; border-top: 1px solid var(--color-text); }

.layout-minimal .head { border-bottom: 0; }
.layout-minimal .company-name, .layout-minimal .title { font-weight: 600; }
.layout-minimal .title { text-transform: none; letter-spacing: 0; }
.layout-minimal .box { border: 0; padding: 6px 0; background: transparent; }
.layout-minimal table.lines th { background: transparent; color: var(--color-primary); border: 0; border-bottom: 1px solid var(--color-primary); }
.layout-minimal table.lines td { border: 0; border-bottom: 1px solid var(--color-border); }
.layout-minimal table.lines tbody tr:nth-child(even) td { background: transparent; }
.layout-minimal table.breakup th { background: transparent; }
.layout-minimal table.breakup th, .layout-minimal table.breakup td { border: 0; border-bottom: 1px solid var(--color-border); }
.layout-minimal table.totals tr.strong td { background: transparent; }
.layout-minimal .words { border: 0; padding: 5px 0; background: transparent; }
`;

const TEXT_SCALE: Record<PrintTextSize, number> = { small: 0.9, normal: 1, large: 1.12 };

export function salesPdfCss(brand: DocumentBrand, opts: { paper: 'A4' | 'A5'; locale: string; textSize: PrintTextSize }): string {
  const small = opts.paper === 'A5';
  const pt = (a5: number, a4: number): string => `${Math.round((small ? a5 : a4) * TEXT_SCALE[opts.textSize] * 10) / 10}pt`;
  const devanagari = opts.locale === 'hi' ? "'Noto Sans Devanagari', " : '';
  return `${brandVariablesCss(brand)}
@page { size: ${opts.paper}; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  font-family: ${devanagari}var(--font-family), system-ui, sans-serif;
  font-size: ${pt(8, 9)};
  line-height: 1.35;
  color: var(--color-text);
  background: var(--color-surface);
}
.doc { position: relative; }
.head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding-bottom: 8px; border-bottom: 2px solid var(--color-primary); }
.head .company { display: flex; gap: 10px; align-items: flex-start; }
.logo { max-height: ${small ? '40px' : '56px'}; max-width: ${small ? '90px' : '130px'}; object-fit: contain; }
.company-name { font-size: ${pt(12, 14)}; font-weight: 700; color: var(--color-primary); }
.muted { color: var(--color-text-muted); }
.title-block { text-align: right; }
.title { font-size: ${pt(13, 16)}; font-weight: 700; color: var(--color-primary); text-transform: uppercase; letter-spacing: 0.04em; }
.copy { margin-top: 2px; font-size: ${pt(7, 8)}; color: var(--color-text-muted); }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; }
.box { border: 1px solid var(--color-border); border-radius: var(--radius); padding: 6px 8px; background: var(--color-surface); }
.box h3 { margin: 0 0 3px; font-size: ${pt(7, 8)}; text-transform: uppercase; letter-spacing: 0.05em; color: var(--color-text-muted); }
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
table.lines.plain tbody tr:nth-child(even) td { background: transparent; }
.sub { display: block; font-size: ${pt(6.5, 7.5)}; color: var(--color-text-muted); }
.lower { display: grid; grid-template-columns: 1.3fr 1fr; gap: 10px; margin-top: 8px; align-items: start; break-inside: avoid; }
table.totals { width: 100%; border-collapse: collapse; }
table.totals td { padding: 2px 6px; text-align: right; }
table.totals td:first-child { text-align: left; color: var(--color-text-muted); }
table.totals tr.strong td { font-weight: 700; font-size: ${pt(10, 11)}; color: var(--color-primary); border-top: 2px solid var(--color-primary); background: var(--color-primary-subtle); }
table.breakup { width: 100%; border-collapse: collapse; margin-top: 8px; }
table.breakup th { background: var(--color-surface-muted); border: 1px solid var(--color-border); padding: 3px 4px; text-align: right; font-weight: 600; }
table.breakup td { border: 1px solid var(--color-border); padding: 2px 4px; text-align: right; }
.words { margin-top: 8px; padding: 5px 8px; border: 1px solid var(--color-border); border-radius: var(--radius); background: var(--color-surface-muted); break-inside: avoid; }
.words strong { color: var(--color-text); }
.pre { white-space: pre-wrap; overflow-wrap: anywhere; }
.bottom { display: grid; grid-template-columns: 1.3fr 1fr; gap: 10px; margin-top: 8px; break-inside: avoid; }
.scan-to-pay { display: flex; gap: 8px; align-items: center; break-inside: avoid; }
.scan-to-pay .qr { width: ${small ? '26mm' : '32mm'}; height: ${small ? '26mm' : '32mm'}; flex-shrink: 0; }
.scan-to-pay .amount { font-size: ${pt(10, 12)}; font-weight: 700; }
.einvoice { display: flex; gap: 10px; align-items: center; break-inside: avoid; }
.einvoice .qr { width: ${small ? '38mm' : '45mm'}; height: ${small ? '38mm' : '45mm'}; flex-shrink: 0; }
.einvoice .long { overflow-wrap: anywhere; }
.einvoice .practice { font-weight: 700; color: var(--color-danger); }
.signature { text-align: right; padding-top: 6px; }
${signatureCss(small)}
.signature .line { border-top: 1px solid var(--color-border-strong); padding-top: 3px; }
.watermark {
  position: fixed; top: 38%; left: 0; right: 0; text-align: center;
  font-size: ${pt(56, 84)}; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em;
  color: var(--color-danger); opacity: 0.12; transform: rotate(-30deg); pointer-events: none; z-index: 10;
}
.footer-note { margin-top: 8px; text-align: center; color: var(--color-text-muted); }
.copy { max-width: 240px; margin-left: auto; }
.gap { margin-top: 8px; }
${LAYOUT_CSS}
/* The designer's preview shows the sheet on screen; the printer has its own margins. */
@media screen { body { width: ${small ? '148mm' : '210mm'}; min-height: ${small ? '210mm' : '297mm'}; padding: ${small ? '8mm' : '12mm'}; } }
`;
}
