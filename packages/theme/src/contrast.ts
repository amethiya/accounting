import type { Brand } from './brand.js';
import type { ColorToken } from './tokens/semantic.js';

export type ThemeMode = 'light' | 'dark';

/**
 * A pure WCAG 2.x relative-luminance / contrast-ratio implementation, self-contained so
 * this module carries no runtime dependency on a colour library. Exposed only via the
 * `@books/theme/contrast` subpath export (not the package root) so it stays out of the
 * app bundles — nothing renders with it, it only validates brand files (T-0311 WP-F).
 */
function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const int = Number.parseInt(full, 16);
  return [(int >> 16) & 255, (int >> 8) & 255, int & 255];
}

function channelLuminance(channel8bit: number): number {
  const c = channel8bit / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

/** WCAG 2.x contrast ratio between two opaque colours, order-independent, in [1, 21]. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

interface Pair {
  fg: ColorToken;
  bg: ColorToken;
  min: number;
}

const SURFACES = ['background', 'surface', 'surfaceMuted', 'surfaceElevated'] as const;

/**
 * The token-contract threshold table, transcribed from T-0311's *Design → Palette*
 * "Contrast" table. Every brand, in every mode, must clear every pair here (WP-F AC8,
 * proved per portal by that portal's own `app/theme/brands.test.ts`).
 */
export const PAIRS: Pair[] = [
  ...SURFACES.flatMap((bg): Pair[] => [
    { fg: 'text', bg, min: 4.5 },
    { fg: 'textMuted', bg, min: 4.5 },
  ]),
  { fg: 'textSubtle', bg: 'surface', min: 4.5 },
  { fg: 'borderStrong', bg: 'surface', min: 3 },
  { fg: 'borderStrong', bg: 'surfaceMuted', min: 3 },
  { fg: 'primaryForeground', bg: 'primary', min: 4.5 },
  { fg: 'primaryForeground', bg: 'primaryHover', min: 4.5 },
  { fg: 'primary', bg: 'surface', min: 4.5 },
  { fg: 'primary', bg: 'primarySubtle', min: 4.5 },
  // The page-title band in dark mode.
  { fg: 'text', bg: 'primarySubtle', min: 4.5 },
  { fg: 'ring', bg: 'surface', min: 3 },
  { fg: 'ring', bg: 'background', min: 3 },
  { fg: 'success', bg: 'surface', min: 4.5 },
  { fg: 'success', bg: 'successSubtle', min: 4.5 },
  { fg: 'successForeground', bg: 'success', min: 4.5 },
  { fg: 'warning', bg: 'surface', min: 4.5 },
  { fg: 'warning', bg: 'warningSubtle', min: 4.5 },
  { fg: 'warningForeground', bg: 'warning', min: 4.5 },
  { fg: 'danger', bg: 'surface', min: 4.5 },
  { fg: 'danger', bg: 'dangerSubtle', min: 4.5 },
  { fg: 'dangerForeground', bg: 'danger', min: 4.5 },
  { fg: 'info', bg: 'surface', min: 4.5 },
  { fg: 'info', bg: 'infoSubtle', min: 4.5 },
  { fg: 'infoForeground', bg: 'info', min: 4.5 },
];

export interface ContrastViolation {
  fg: ColorToken;
  bg: ColorToken;
  ratio: number;
  min: number;
}

/**
 * Every `PAIRS` entry that fails its WCAG AA minimum for this brand and mode. Empty
 * means the brand clears the whole *Design → Palette* table. Callers should run the
 * brand through `assertBrand` first — this throws if the requested mode's colour set
 * is absent rather than silently comparing `undefined`.
 */
export function contrastViolations(brand: Brand, mode: ThemeMode): ContrastViolation[] {
  const colors = mode === 'light' ? brand.colors : brand.darkColors;
  if (!colors) {
    throw new Error(`Brand has no colours for "${mode}" mode — run it through assertBrand() first.`);
  }
  const violations: ContrastViolation[] = [];
  for (const { fg, bg, min } of PAIRS) {
    const ratio = contrastRatio(colors[fg], colors[bg]);
    if (ratio < min) {
      violations.push({ fg, bg, ratio, min });
    }
  }
  return violations;
}
