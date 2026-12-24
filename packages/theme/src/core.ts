/**
 * The framework-free half of the theme package: brand validation, token names and CSS variable generation,
 * without the Tailwind preset. Server-side renderers (the sales PDFs, T-1307) import this entry so the
 * backend does not load Tailwind.
 */
export * from './brand.js';
export * from './generateCssVars.js';
export * from './palette.js';
export * from './tokens/semantic.js';
