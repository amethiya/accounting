import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useId } from 'react';
import type { ElementType, ReactNode } from 'react';

import { Badge } from './Badge.js';
import { Skeleton } from './Skeleton.js';
import { cn } from '../lib/cn.js';
import { useUiText } from '../text/useUiText.js';

export interface StatCardTrend {
  direction: 'up' | 'down' | 'flat';
  label: ReactNode;
  tone: 'success' | 'danger' | 'neutral';
}

export interface StatCardProps {
  label: string;
  /** The figure. Pass "—" when unknown; never an invented number. */
  value: ReactNode;
  icon?: LucideIcon;
  description?: string;
  /** Badge next to the label, e.g. "Coming soon". */
  status?: ReactNode;
  trend?: StatCardTrend;
  loading?: boolean;
  /** Makes the whole card a link. Pair with `linkComponent` for a router link. */
  href?: string;
  linkComponent?: ElementType;
  onClick?: () => void;
  footer?: ReactNode;
  className?: string;
}

const TREND_TONE: Record<StatCardTrend['tone'], string> = {
  success: 'text-success',
  danger: 'text-danger',
  neutral: 'text-text-muted',
};
const TREND_ICON = { up: ArrowUpRight, down: ArrowDownRight, flat: ArrowRight } as const;

const CARD =
  'flex flex-col gap-3 rounded-lg border border-border bg-surface p-5 text-left shadow-card';
const INTERACTIVE =
  'transition-shadow motion-safe:hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

/** A KPI tile: label, large tabular figure, optional trend, status badge and footer. */
export function StatCard({
  label,
  value,
  icon: Icon,
  description,
  status,
  trend,
  loading = false,
  href,
  linkComponent,
  onClick,
  footer,
  className,
}: StatCardProps) {
  const text = useUiText();
  const hintId = useId();
  const TrendIcon = trend ? TREND_ICON[trend.direction] : null;

  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="line-clamp-2 text-sm font-medium text-text-muted">{label}</span>
          {status ? (
            <Badge variant="neutral" className="whitespace-nowrap">
              {status}
            </Badge>
          ) : null}
        </div>
        {Icon ? (
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary-subtle text-primary"
          >
            <Icon className="h-4 w-4" />
          </span>
        ) : null}
      </div>
      {loading ? (
        <Skeleton className="h-9 w-28" />
      ) : (
        <p className="text-3xl font-semibold tabular-nums text-text">{value}</p>
      )}
      {trend && TrendIcon && !loading ? (
        <p className={cn('flex items-center gap-1 text-sm font-medium', TREND_TONE[trend.tone])}>
          <TrendIcon aria-hidden="true" className="h-4 w-4" />
          {trend.label}
        </p>
      ) : null}
      {description ? <p className="text-xs text-text-muted">{description}</p> : null}
      {footer ? <div className="border-t border-border pt-3 text-sm text-text-muted">{footer}</div> : null}
    </>
  );

  if (href) {
    const Link = linkComponent ?? 'a';
    const linkProps = linkComponent ? { to: href } : { href };
    return (
      <Link
        {...linkProps}
        aria-describedby={hintId}
        className={cn(CARD, INTERACTIVE, 'block', className)}
      >
        {body}
        <span id={hintId} className="sr-only">
          {text.statCard.open({ label })}
        </span>
      </Link>
    );
  }
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-describedby={hintId}
        className={cn(CARD, INTERACTIVE, 'w-full', className)}
      >
        {body}
        <span id={hintId} className="sr-only">
          {text.statCard.open({ label })}
        </span>
      </button>
    );
  }
  return <div className={cn(CARD, className)}>{body}</div>;
}
