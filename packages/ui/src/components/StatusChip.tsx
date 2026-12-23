import { AlertTriangle, CheckCircle2, CircleDashed, CircleDot, Clock, Contrast } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { forwardRef } from 'react';
import type { HTMLAttributes } from 'react';

import { cn } from '../lib/cn.js';

export type StatusChipTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'primary';
export type StatusChipSize = 'sm' | 'md';

const TONE_CLASSES: Record<StatusChipTone, string> = {
  neutral: 'bg-surface-muted text-text-muted',
  info: 'bg-info-subtle text-info',
  success: 'bg-success-subtle text-success',
  warning: 'bg-warning-subtle text-warning',
  danger: 'bg-danger-subtle text-danger',
  primary: 'bg-primary-subtle text-primary',
};

/** The sign that goes with each meaning: done, waiting, partly there, late, not started. */
export const STATUS_ICONS: Record<StatusChipTone, LucideIcon> = {
  neutral: CircleDashed,
  info: Clock,
  success: CheckCircle2,
  warning: Contrast,
  danger: AlertTriangle,
  primary: CircleDot,
};

const SIZE_CLASSES: Record<StatusChipSize, string> = {
  sm: 'gap-1 px-2 py-0.5 text-xs',
  md: 'gap-1.5 px-2.5 py-1 text-sm',
};

export interface StatusChipProps extends HTMLAttributes<HTMLSpanElement> {
  tone: StatusChipTone;
  size?: StatusChipSize;
  /** The leading icon. Default true; the label is always present, so colour is never the only signal. */
  dot?: boolean;
  /** A more exact sign than the tone's own. */
  icon?: LucideIcon;
}

/** One tone per meaning (design system section 7). `Badge` stays for counts and plain labels. */
export const StatusChip = forwardRef<HTMLSpanElement, StatusChipProps>(
  ({ tone, size = 'sm', dot = true, icon, className, children, ...props }, ref) => {
    const Icon = icon ?? STATUS_ICONS[tone];
    return (
    <span
      ref={ref}
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-full font-semibold',
        TONE_CLASSES[tone],
        SIZE_CLASSES[size],
        className,
      )}
      {...props}
    >
      {dot ? <Icon aria-hidden="true" className={size === 'sm' ? 'h-3.5 w-3.5 shrink-0' : 'h-4 w-4 shrink-0'} /> : null}
      {children}
    </span>
    );
  },
);
StatusChip.displayName = 'StatusChip';
