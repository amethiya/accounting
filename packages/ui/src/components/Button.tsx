import { Slot } from '@radix-ui/react-slot';
import { forwardRef } from 'react';
import type { ButtonHTMLAttributes } from 'react';

import { Spinner } from './Spinner.js';
import { AutoTooltip } from './Tooltip.js';
import { cn } from '../lib/cn.js';
import { isDev } from '../lib/isDev.js';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'icon';

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

// Every value here is a semantic Tailwind class backed by a CSS variable from
// packages/theme (HANDOFF §7.3). No hex, no rgb(), no palette classes.
const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-primary-foreground border border-transparent hover:bg-primary-hover',
  secondary: 'bg-surface-muted text-text border border-border hover:bg-surface',
  outline: 'bg-surface text-text border border-border-strong hover:bg-surface-muted',
  ghost: 'bg-transparent text-text border border-transparent hover:bg-surface-muted',
  // Danger uses danger-foreground, never primary-foreground — it is a distinct tone.
  danger: 'bg-danger text-danger-foreground border border-transparent hover:opacity-90',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'whitespace-nowrap h-8 px-3 text-sm gap-1.5',
  md: 'h-10 px-4 text-base gap-2',
  icon: 'h-10 w-10 p-0',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Render as the child element via Radix Slot instead of a <button>. */
  asChild?: boolean;
  /** Disables the button, shows a Spinner and sets aria-busy. */
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'primary',
      size = 'md',
      asChild = false,
      loading = false,
      disabled,
      children,
      ...props
    },
    ref,
  ) => {
    if (isDev && size === 'icon' && !props['aria-label'] && !props['aria-labelledby']) {
      console.error(
        'Button: size="icon" requires an aria-label (or aria-labelledby) for screen reader users.',
      );
    }

    const Comp = asChild ? Slot : 'button';
    const button = (
      <Comp
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        data-variant={variant}
        className={cn(
          'inline-flex items-center justify-center rounded-md font-medium',
          'transition-[color,background-color,border-color,opacity,transform] duration-fast ease-standard',
          'motion-safe:active:scale-[0.98]',
          FOCUS_RING,
          'disabled:pointer-events-none disabled:opacity-50',
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          className,
        )}
        {...props}
      >
        {/* Slot needs exactly one child element, so asChild passes it through untouched (no spinner slot). */}
        {asChild ? (
          children
        ) : (
          <>
            {loading ? (
              <Spinner size={size === 'sm' ? 14 : 16} className="border-current border-t-transparent" />
            ) : null}
            {children}
          </>
        )}
      </Comp>
    );
    return size === 'icon' ? <AutoTooltip label={props['aria-label']}>{button}</AutoTooltip> : button;
  },
);
Button.displayName = 'Button';
