import { forwardRef } from 'react';
import type { HTMLAttributes } from 'react';

import { cn } from '../lib/cn.js';
import { useUiText } from '../text/useUiText.js';

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';
/** @deprecated use BadgeTone */
export type BadgeVariant = BadgeTone;

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-surface-muted text-text-muted',
  success: 'bg-success-subtle text-success',
  warning: 'bg-warning-subtle text-warning',
  danger: 'bg-danger-subtle text-danger',
  info: 'bg-info-subtle text-info',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeTone;
}

export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className, variant = 'neutral', ...props }, ref) => (
    <span
      ref={ref}
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
        TONE_CLASSES[variant],
        className,
      )}
      {...props}
    />
  ),
);
Badge.displayName = 'Badge';

export interface StatusBadgeProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  status: 'active' | 'inactive';
}

/** A Badge preset for the active/inactive master-record lifecycle, with a leading dot (never colour alone). */
export const StatusBadge = forwardRef<HTMLSpanElement, StatusBadgeProps>(
  ({ status, className, ...props }, ref) => {
    const text = useUiText();
    return (
    <Badge
      ref={ref}
      variant={status === 'active' ? 'success' : 'neutral'}
      className={cn('gap-1', className)}
      {...props}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
      {status === 'active' ? text.statusBadge.active : text.statusBadge.inactive}
    </Badge>
    );
  },
);
StatusBadge.displayName = 'StatusBadge';
