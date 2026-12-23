/// <reference lib="dom" />
import type { Brand } from './brand.js';
import { colorVarName } from './tokens/semantic.js';

export type ThemeMode = 'light' | 'dark';

function colorsForMode(brand: Brand, mode: ThemeMode): Record<string, string> {
  if (mode === 'dark') {
    if (!brand.darkColors) {
      throw new Error('Brand has no "darkColors" — cannot generate dark-mode variables. Run it through assertBrand() first.');
    }
    return brand.darkColors;
  }
  return brand.colors;
}

/**
 * The page-title band. Derived, not brand tokens, so every partner brand gets one without a new value: the brand's
 * primary in light mode, its quiet primary tint in dark mode (a full-strength band would glare there).
 */
function headerVars(colors: Record<string, string>, mode: ThemeMode): Record<string, string> {
  const band = mode === 'light' ? colors['primary'] : colors['primarySubtle'];
  const ink = mode === 'light' ? colors['primaryForeground'] : colors['text'];
  return {
    '--color-header': band ?? '',
    '--color-header-foreground': ink ?? '',
    '--color-header-hover': `color-mix(in srgb, ${ink} 14%, ${band})`,
    '--color-header-border': `color-mix(in srgb, ${ink} 50%, ${band})`,
  };
}

/**
 * Brand JSON → CSS custom properties. This is the hinge of the white-label system:
 * a value changed in one JSON file lands here, becomes a CSS variable on :root, and
 * every Tailwind utility and every PDF template reads it from there.
 *
 * `mode` defaults to `'light'`, so every existing caller (admin's `applyBrand`, PDF
 * templates) is unchanged. Passing `'dark'` reads `brand.darkColors` instead (T-0311 D1).
 */
export function generateCssVars(brand: Brand, mode: ThemeMode = 'light'): Record<string, string> {
  const vars: Record<string, string> = {
    '--radius': brand.radius,
    '--font-family': brand.fontFamily,
  };
  for (const [token, value] of Object.entries(colorsForMode(brand, mode))) {
    vars[colorVarName(token)] = value;
  }
  return { ...vars, ...headerVars(colorsForMode(brand, mode), mode) };
}

/** Serialise to a `:root { … }` block — used by PDF templates and server-rendered HTML.
 * Light mode only; PDFs are not themed. */
export function toCssText(brand: Brand, selector = ':root'): string {
  const body = Object.entries(generateCssVars(brand, 'light'))
    .map(([name, value]) => `  ${name}: ${value};`)
    .join('\n');
  return `${selector} {\n${body}\n}`;
}

/** Apply to a live document — used by both React portals at bootstrap. Light mode only.
 * `Frontend/web` must stop calling this once it adopts theme modes (T-0311 D1): setting
 * inline variables on `:root` would override the `html[data-theme]` selectors that
 * `toThemeStylesheet`/`installBrandStylesheet` emit. `Frontend/admin` keeps calling it —
 * it stays light-mode only in this ticket. */
export function applyBrand(brand: Brand, root: HTMLElement): void {
  for (const [name, value] of Object.entries(generateCssVars(brand, 'light'))) {
    root.style.setProperty(name, value);
  }
}

/**
 * Renders both modes of a brand into one stylesheet, keyed on `html[data-theme]`
 * (T-0311 D1). The light block also carries `--radius` and `--font-family` — the
 * dark block only overrides colours, since those two never vary by mode and the
 * cascade already supplies them from `:root`. Each block sets `color-scheme` so the
 * browser's own UA-controlled surfaces (scrollbars, form controls, the canvas behind
 * the first paint) follow the mode too — this, not a colour value, is what prevents a
 * white flash before the stylesheet is installed.
 *
 * Throws if `brand.darkColors` is absent — callers should always run the brand
 * through `assertBrand` first, which guarantees it.
 */
export function toThemeStylesheet(brand: Brand): string {
  if (!brand.darkColors) {
    throw new Error('Brand has no "darkColors" — cannot build a dark-mode stylesheet. Run it through assertBrand() first.');
  }
  const lightVars = generateCssVars(brand, 'light');
  const lightBody = [
    ...Object.entries(lightVars).map(([name, value]) => `  ${name}: ${value};`),
    '  color-scheme: light;',
  ].join('\n');

  const darkBody = [
    ...Object.entries(brand.darkColors).map(([token, value]) => `  ${colorVarName(token)}: ${value};`),
    ...Object.entries(headerVars(brand.darkColors, 'dark')).map(([name, value]) => `  ${name}: ${value};`),
    '  color-scheme: dark;',
  ].join('\n');

  return [
    `:root, :root[data-theme="light"] {\n${lightBody}\n}`,
    `:root[data-theme="dark"] {\n${darkBody}\n}`,
  ].join('\n\n');
}

/**
 * Creates (or replaces) `<style id="brand-theme">` in `<head>` with the brand's
 * generated stylesheet (T-0311 D1). `Frontend/web`'s `main.tsx` calls this
 * synchronously, before `createRoot`, so both modes' variables exist before React
 * mounts — the pre-paint inline script in `index.html` has already set
 * `data-theme` by then, so the correct block applies immediately.
 */
export function installBrandStylesheet(brand: Brand, doc: Document): void {
  doc.getElementById('brand-theme')?.remove();
  const style = doc.createElement('style');
  style.id = 'brand-theme';
  style.textContent = toThemeStylesheet(brand);
  doc.head.appendChild(style);
}
