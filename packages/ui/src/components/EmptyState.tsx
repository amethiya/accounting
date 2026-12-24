import { SearchX } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { createElement, isValidElement } from 'react';
import type { ReactNode } from 'react';

import { cn } from '../lib/cn.js';

export type EmptyStateVariant = 'page' | 'inline' | 'search';

export interface EmptyStateProps {
  /** An element, or a component such as a Lucide icon (rendered at 24px). */
  icon?: ReactNode | LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  secondaryAction?: ReactNode;
  /** `page` (default): centred hero. `inline`: compact, for cards. `search`: no-results, default `SearchX` icon. */
  variant?: EmptyStateVariant;
  className?: string;
}

function renderIcon(icon: EmptyStateProps['icon']): ReactNode {
  if (icon == null || icon === false) return null;
  if (isValidElement(icon) || typeof icon === 'string' || typeof icon === 'number') return icon;
  if (typeof icon === 'function' || (typeof icon === 'object' && '$$typeof' in icon)) {
    return createElement(icon as LucideIcon, { className: 'h-6 w-6', 'aria-hidden': 'true' });
  }
  return icon as ReactNode;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  secondaryAction,
  variant = 'page',
  className,
}: EmptyStateProps) {
  const resolvedIcon = renderIcon(icon ?? (variant === 'search' ? SearchX : undefined));
  const inline = variant === 'inline';
  return (
    <div
      className={cn(
        'flex gap-3',
        inline ? 'items-start px-4 py-4 text-left' : 'flex-col items-center px-6 py-12 text-center',
        className,
      )}
    >
      {resolvedIcon ? (
        <div
          aria-hidden="true"
          className={cn(
            'flex shrink-0 items-center justify-center rounded-full',
            inline ? 'h-8 w-8 bg-surface-muted text-text-subtle' : 'h-12 w-12 bg-primary-subtle text-primary',
          )}
        >
          {resolvedIcon}
        </div>
      ) : null}
      <div className={cn('flex flex-col gap-1', !inline && 'max-w-md')}>
        <p className={cn('font-medium text-text', inline ? 'text-base' : 'text-md')}>{title}</p>
        {description ? <p className="text-sm text-text-muted">{description}</p> : null}
        {action || secondaryAction ? (
          <div className={cn('mt-3 flex flex-wrap items-center gap-2', !inline && 'justify-center')}>
            {action}
            {secondaryAction}
          </div>
        ) : null}
      </div>
    </div>
  );
}
