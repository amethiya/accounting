/**
 * Semantic token NAMES. These are the contract between a brand file and the UI.
 *
 * A component never asks for "green" — it asks for `primary`. A brand file supplies
 * a value for every name here, for both `colors` (light) and `darkColors` (dark —
 * T-0311 D1), and `generateCssVars` turns each into a CSS custom property. Adding a
 * name here means every brand file must supply it in both modes.
 */

export const COLOR_TOKENS = [
  'background',
  'surface',
  'surfaceMuted',
  'surfaceElevated',
  'overlay',
  'border',
  'borderStrong',
  'text',
  'textMuted',
  'textSubtle',
  'primary',
  'primaryHover',
  'primaryForeground',
  'primarySubtle',
  'ring',
  'success',
  'successSubtle',
  'successForeground',
  'warning',
  'warningSubtle',
  'warningForeground',
  'danger',
  'dangerSubtle',
  'dangerForeground',
  'info',
  'infoSubtle',
  'infoForeground',
  // T-4001 D1: navigation sidebar (shell nav only) and chart series.
  'sidebar',
  'sidebarForeground',
  'sidebarMuted',
  'sidebarHover',
  'sidebarActive',
  'sidebarActiveForeground',
  'sidebarBorder',
  'chart1',
  'chart2',
  'chart3',
  'chart4',
  'chart5',
  'chart6',
] as const;

export type ColorToken = (typeof COLOR_TOKENS)[number];

/** Everyday names for tokens, usable as Tailwind colours: `bg-secondary`, `text-error`, `bg-disabled`, `bg-highlight`. */
export const COLOR_ALIASES = {
  secondary: 'surfaceMuted',
  'secondary-foreground': 'text',
  error: 'danger',
  'error-subtle': 'dangerSubtle',
  'error-foreground': 'dangerForeground',
  enabled: 'success',
  'enabled-subtle': 'successSubtle',
  disabled: 'surfaceMuted',
  'disabled-foreground': 'textSubtle',
  highlight: 'primarySubtle',
  'highlight-foreground': 'primary',
} as const satisfies Record<string, ColorToken>;

/** camelCase token name → kebab-case, shared by the CSS variable name and the Tailwind colour key. `surfaceMuted` → `surface-muted`, `chart3` → `chart-3`. */
export function toKebabCase(token: string): string {
  return token.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`).replace(/(\D)(\d)/g, '$1-$2');
}

/** camelCase token name → CSS custom property name. `surfaceMuted` → `--color-surface-muted`. */
export function colorVarName(token: string): string {
  return `--color-${toKebabCase(token)}`;
}
