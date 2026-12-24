/**
 * Base tokens — the parts of the design system a brand does NOT get to change.
 *
 * Spacing, radii scale, type scale, shadows and z-index are structural: they keep
 * every white-label deployment recognisably the same product. Only the values in
 * `brands/*.json` (colour, radius unit, font family, logo) vary per partner.
 */

export const spacing = {
  0: '0px',
  1: '4px',
  2: '8px',
  3: '12px',
  4: '16px',
  5: '20px',
  6: '24px',
  8: '32px',
  10: '40px',
  12: '48px',
  16: '64px',
} as const;

/** Multipliers applied to the brand's `radius` value, so one brand knob scales all corners. */
export const radiusScale = {
  none: '0',
  sm: 'calc(var(--radius) * 0.5)',
  DEFAULT: 'var(--radius)',
  md: 'var(--radius)',
  lg: 'calc(var(--radius) * 1.5)',
  xl: 'calc(var(--radius) * 2)',
  full: '9999px',
} as const;

/** Tailwind's fontSize shape: [size, { lineHeight }]. Mutable on purpose — Tailwind's own types reject readonly tuples. */
export const fontSize: Record<string, [string, { lineHeight: string }]> = {
  '2xs': ['10px', { lineHeight: '14px' }],
  xs: ['11px', { lineHeight: '16px' }],
  sm: ['13px', { lineHeight: '18px' }],
  base: ['14px', { lineHeight: '20px' }],
  md: ['15px', { lineHeight: '22px' }],
  lg: ['17px', { lineHeight: '24px' }],
  xl: ['20px', { lineHeight: '28px' }],
  '2xl': ['24px', { lineHeight: '32px' }],
  '3xl': ['30px', { lineHeight: '38px' }],
  display: ['32px', { lineHeight: '40px' }],
};

export const shadow = {
  xs: '0 1px 1px rgb(0 0 0 / 0.03)',
  card: '0 1px 2px rgb(16 24 40 / 0.04), 0 1px 3px rgb(16 24 40 / 0.06)',
  sm: '0 1px 2px rgb(0 0 0 / 0.04)',
  DEFAULT: '0 1px 3px rgb(0 0 0 / 0.08), 0 1px 2px rgb(0 0 0 / 0.04)',
  md: '0 4px 12px -2px rgb(0 0 0 / 0.10)',
  lg: '0 12px 32px -8px rgb(0 0 0 / 0.16)',
} as const;

/** Strings, not numbers — Tailwind's theme values are strings. */
export const zIndex = {
  base: '0',
  dropdown: '1000',
  sticky: '1100',
  overlay: '1200',
  modal: '1300',
  popover: '1400',
  toast: '1500',
} as const;
