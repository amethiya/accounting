import type { HTMLAttributes } from 'react';

import { cn } from './cn.js';

/**
 * Wraps content that replaces a skeleton so it fades in instead of popping.
 * Opacity only: nothing moves, so dense screens never shift (T-0501 section G).
 */
export function FadeIn({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('animate-in fade-in duration-base ease-enter', className)} {...props} />;
}

const ROW_SETTLE = '[transition:background-color_calc(var(--motion-duration-slower)*4)_var(--motion-ease-standard)]';

/**
 * "Just changed" table rows: apply `rowChangedClass` on the changed row, then swap to
 * `rowSettledClass` a frame later; the background eases from `bg-primary-subtle` back to
 * transparent over slower x 4. Colour only, rows never move.
 */
export const rowChangedClass = `bg-primary-subtle ${ROW_SETTLE}`;
export const rowSettledClass = `bg-transparent ${ROW_SETTLE}`;
