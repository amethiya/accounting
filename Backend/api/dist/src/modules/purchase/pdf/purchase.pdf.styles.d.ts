import type { DocumentBrand } from '../../branding/branding.service.js';
/**
 * T-1407 D2: the stylesheet of a purchase document. The only colour values come from the brand, through
 * `generateCssVars`, as variables on `:root`; the component CSS below references `var(--color-*)`, the brand
 * radius (`var(--radius)`) and `var(--font-family)` only. There is no colour literal in this folder
 * (HANDOFF section 9.6). No web fonts are fetched: the brand's font family falls back to the system's.
 */
export declare function brandVariablesCss(brand: DocumentBrand): string;
export declare function purchasePdfCss(brand: DocumentBrand, opts: {
    paper: 'A4' | 'A5';
    locale: string;
}): string;
