/**
 * Shared motion class strings (T-0501 section G). Pure CSS: `tailwindcss-animate`
 * keyframes driven by Radix `data-state`, with durations and easings that resolve to
 * the `--motion-*` variables from `@books/theme`. Under `prefers-reduced-motion` those
 * variables collapse to ~0 and every slide/zoom is `motion-safe:` only.
 * Never animate layout properties (no `transition-all`, height or width).
 */

export const OVERLAY_MOTION = [
  'data-[state=open]:animate-in data-[state=open]:fade-in data-[state=open]:duration-slow data-[state=open]:ease-enter',
  'data-[state=closed]:animate-out data-[state=closed]:fade-out data-[state=closed]:duration-base data-[state=closed]:ease-exit',
].join(' ');

/** Centred dialog panel: overlay motion plus a subtle zoom (motion-safe only). */
export const DIALOG_MOTION = [
  OVERLAY_MOTION,
  'motion-safe:data-[state=open]:zoom-in-95 motion-safe:data-[state=closed]:zoom-out-95',
].join(' ');

export const SHEET_MOTION: Record<'left' | 'right', string> = {
  right: [
    OVERLAY_MOTION,
    'motion-safe:data-[state=open]:slide-in-from-right motion-safe:data-[state=closed]:slide-out-to-right',
  ].join(' '),
  left: [
    OVERLAY_MOTION,
    'motion-safe:data-[state=open]:slide-in-from-left motion-safe:data-[state=closed]:slide-out-to-left',
  ].join(' '),
};

/** Dropdown, popover, select and combobox lists: fast fade plus a 4px side-aware drift. */
export const POPUP_MOTION = [
  'data-[state=open]:animate-in data-[state=open]:fade-in data-[state=open]:duration-base data-[state=open]:ease-enter',
  'data-[state=closed]:animate-out data-[state=closed]:fade-out data-[state=closed]:duration-fast data-[state=closed]:ease-exit',
  'motion-safe:data-[side=bottom]:slide-in-from-top-1 motion-safe:data-[side=top]:slide-in-from-bottom-1',
  'motion-safe:data-[side=left]:slide-in-from-right-1 motion-safe:data-[side=right]:slide-in-from-left-1',
].join(' ');

export const TOAST_MOTION = [
  'data-[state=open]:animate-in data-[state=open]:fade-in data-[state=open]:duration-base data-[state=open]:ease-enter',
  'motion-safe:data-[state=open]:slide-in-from-bottom-full motion-safe:sm:data-[state=open]:slide-in-from-right-full',
  'data-[state=closed]:animate-out data-[state=closed]:fade-out data-[state=closed]:duration-fast data-[state=closed]:ease-exit',
  'data-[swipe=move]:translate-x-[var(--radix-toast-swipe-move-x)] data-[swipe=cancel]:translate-x-0',
  'data-[swipe=end]:animate-out data-[swipe=end]:fade-out data-[swipe=end]:duration-fast',
].join(' ');
