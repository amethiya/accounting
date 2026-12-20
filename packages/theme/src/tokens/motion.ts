/**
 * Motion tokens (T-0501 D9). These are mechanism, not brand: a partner brand file
 * cannot change them, so every white-label deployment moves the same way.
 *
 * They reach CSS as `--motion-*` variables from the Tailwind preset (`addBase`), not
 * from `generateCssVars`. Under `prefers-reduced-motion: reduce` the preset collapses
 * every duration to ~0 and every distance to 0.
 */

export const MOTION_DURATION = {
  instant: '0ms',
  fast: '120ms',
  base: '180ms',
  slow: '240ms',
  slower: '320ms',
} as const;

export const MOTION_EASE = {
  standard: 'cubic-bezier(0.2, 0, 0, 1)',
  enter: 'cubic-bezier(0.05, 0.7, 0.1, 1)',
  exit: 'cubic-bezier(0.3, 0, 0.8, 0.15)',
} as const;

export const MOTION_DISTANCE = {
  sm: '4px',
  md: '8px',
} as const;

export type MotionDuration = keyof typeof MOTION_DURATION;
export type MotionEase = keyof typeof MOTION_EASE;
export type MotionDistance = keyof typeof MOTION_DISTANCE;
