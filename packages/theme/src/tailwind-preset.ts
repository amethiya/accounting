import type { Config } from 'tailwindcss';
import plugin from 'tailwindcss/plugin';
import tailwindcssAnimate from 'tailwindcss-animate';

import { fontSize, radiusScale, shadow, spacing, zIndex } from './tokens/base.js';
import { MOTION_DISTANCE, MOTION_DURATION, MOTION_EASE } from './tokens/motion.js';
import { COLOR_ALIASES, COLOR_TOKENS, colorVarName, toKebabCase } from './tokens/semantic.js';

/** Every semantic colour token, as a Tailwind colour keyed by its kebab-case name and
 * resolving to the CSS variable of the same token — generated from `COLOR_TOKENS` so
 * the two can never drift (T-0311: 40 tokens, `bg-surface-elevated`, `text-text-subtle`, …). */
const colors = {
  ...Object.fromEntries(COLOR_TOKENS.map((token) => [toKebabCase(token), `var(${colorVarName(token)})`])),
  // Plain names for common jobs. Each points at a token above, so a brand never sets them.
  ...Object.fromEntries(Object.entries(COLOR_ALIASES).map(([alias, token]) => [alias, `var(${colorVarName(token)})`])),
  // The page-title band, derived per brand in `generateCssVars`.
  ...Object.fromEntries(
    ['header', 'header-foreground', 'header-hover', 'header-border', 'header-action', 'header-action-foreground', 'header-tile', 'header-tile-foreground'].map(
      (name) => [name, `var(--color-${name})`],
    ),
  ),
};

const cssVarMap = (prefix: string, values: Record<string, string>) =>
  Object.fromEntries(Object.entries(values).map(([key, value]) => [`--motion-${prefix}-${key}`, value]));

const asVars = (prefix: string, values: Record<string, string>) =>
  Object.fromEntries(Object.keys(values).map((key) => [key, `var(--motion-${prefix}-${key})`]));

/** Emits the `--motion-*` variables on `:root`, and collapses them under reduced motion (D9). */
const motionBase = plugin(({ addBase }) => {
  addBase({
    ':root': {
      ...cssVarMap('duration', MOTION_DURATION),
      ...cssVarMap('ease', MOTION_EASE),
      ...cssVarMap('distance', MOTION_DISTANCE),
    },
    '@media (prefers-reduced-motion: reduce)': {
      ':root': {
        ...Object.fromEntries(Object.keys(MOTION_DURATION).map((k) => [`--motion-duration-${k}`, '0.01ms'])),
        ...Object.fromEntries(Object.keys(MOTION_DISTANCE).map((k) => [`--motion-distance-${k}`, '0px'])),
      },
    },
  });
});

/**
 * A box that scrolls holds everything inside it, hidden labels (`sr-only`) and native inputs behind a styled control
 * included. Those are `absolute`: with no positioned box around them they stretch the document instead, and the whole
 * page scrolls, menu and all, into empty space. A class that sets a position itself (`fixed`, `sticky`) still wins.
 */
const scrollBase = plugin(({ addBase }) => {
  addBase({
    '.overflow-auto, .overflow-y-auto, .overflow-x-auto': { position: 'relative' },
  });
});

/**
 * The Tailwind half of the theme chain (HANDOFF §7.2, step 3).
 *
 * Every colour utility resolves to a CSS variable rather than a literal, so
 * `bg-primary` renders whatever the active brand set `--color-primary` to.
 * Both portals extend this preset; neither declares a colour of its own.
 *
 * Components must never reach for a `dark:` variant or an opacity modifier on a
 * colour utility (`bg-primary/10`) — a mode is purely a different variable value for
 * the same class, and the variables hold hex/rgba strings, so an opacity modifier
 * would silently fail (T-0311 §Design → Palette rules). Use a `*-subtle` token instead.
 */
const preset: Config = {
  content: [],
  theme: {
    extend: {
      colors,
      borderRadius: radiusScale,
      fontFamily: {
        sans: 'var(--font-family)',
      },
      spacing,
      fontSize,
      boxShadow: shadow,
      zIndex,
      transitionDuration: { DEFAULT: 'var(--motion-duration-base)', ...asVars('duration', MOTION_DURATION) },
      animationDuration: { DEFAULT: 'var(--motion-duration-base)', ...asVars('duration', MOTION_DURATION) },
      // The ticker (T-6709): two equal runs side by side, moved by one of them. Its speed is a reading speed, not a motion token.
      keyframes: { ticker: { from: { transform: 'translateX(0)' }, to: { transform: 'translateX(-50%)' } } },
      animation: { ticker: 'ticker 45s linear infinite' },
      transitionTimingFunction: { DEFAULT: 'var(--motion-ease-standard)', ...asVars('ease', MOTION_EASE) },
      animationTimingFunction: { DEFAULT: 'var(--motion-ease-standard)', ...asVars('ease', MOTION_EASE) },
    },
  },
  plugins: [tailwindcssAnimate, motionBase, scrollBase],
};

export default preset;
