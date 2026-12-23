import {
  AlarmClock,
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  ChartNoAxesColumn,
  Clock,
  HandCoins,
  Hourglass,
  Landmark,
  ReceiptText,
  ShoppingCart,
  TrendingUp,
  UserRoundX,
  Wallet,
} from 'lucide-react';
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

/** What the figure means: money in (`success`), waiting (`info`), needs a look (`warning`), late (`danger`). */
export type StatCardTone = 'primary' | 'info' | 'success' | 'warning' | 'danger';

const TONE: Record<StatCardTone, { card: string; ink: string }> = {
  primary: { card: 'bg-primary-subtle', ink: 'text-primary' },
  info: { card: 'bg-info-subtle', ink: 'text-info' },
  success: { card: 'bg-success-subtle', ink: 'text-success' },
  warning: { card: 'bg-warning-subtle', ink: 'text-warning' },
  danger: { card: 'bg-danger-subtle', ink: 'text-danger' },
};

/** The tone of a card that names none: the same sign has the same colour on every screen. */
const ICON_TONE = new Map<LucideIcon, StatCardTone>([
  [TrendingUp, 'success'],
  [Landmark, 'info'],
  [HandCoins, 'info'],
  [Clock, 'info'],
  [Hourglass, 'info'],
  [ShoppingCart, 'warning'],
  [ReceiptText, 'warning'],
  [Wallet, 'warning'],
  [CalendarClock, 'warning'],
  [UserRoundX, 'warning'],
  [AlarmClock, 'danger'],
  [AlertTriangle, 'danger'],
]);

export interface StatCardProps {
  label: string;
  /** The figure. Pass "—" when unknown; never an invented number. */
  value: ReactNode;
  icon?: LucideIcon | undefined;
  tone?: StatCardTone | undefined;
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
  neutral: 'text-text',
};
const TREND_ICON = { up: ArrowUpRight, down: ArrowDownRight, flat: ArrowRight } as const;

const CARD =
  'rounded-lg p-4 text-left';
const INTERACTIVE =
  'transition-shadow motion-safe:hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

/** A KPI tile: label, large tabular figure, optional trend, status badge and footer. */
export function StatCard({
  label,
  value,
  icon: Icon = ChartNoAxesColumn,
  tone,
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

  const named = tone ?? ICON_TONE.get(Icon) ?? 'primary';
  // Nothing late is not an alarm: a zero keeps the calm colour.
  const calm = (value === 0 || value === '0') && (named === 'danger' || named === 'warning');
  const { card, ink } = TONE[calm ? 'primary' : named];
  const body = (
    <div className="flex h-full items-start gap-3">
      <span aria-hidden="true" className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-surface', ink)}>
        <Icon className="h-5 w-5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2">
          <span className={cn('text-sm font-medium', ink)}>{label}</span>
          {status ? (
            <Badge variant="neutral" className="whitespace-nowrap">
              {status}
            </Badge>
          ) : null}
        </div>
        {loading ? (
          <Skeleton className="h-8 w-28" />
        ) : (
          <p className={cn('break-words text-2xl font-semibold tabular-nums', ink)}>{value}</p>
        )}
        {trend && TrendIcon && !loading ? (
          <p className={cn('flex items-center gap-1 text-sm font-medium', TREND_TONE[trend.tone])}>
            <TrendIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
            {trend.label}
          </p>
        ) : null}
        {description ? <p className="text-sm text-text-muted">{description}</p> : null}
        {footer ? <div className="border-t border-border pt-2 text-sm text-text-muted">{footer}</div> : null}
      </div>
    </div>
  );

  if (href) {
    const Link = linkComponent ?? 'a';
    const linkProps = linkComponent ? { to: href } : { href };
    return (
      <Link
        {...linkProps}
        aria-describedby={hintId}
        className={cn(CARD, card, INTERACTIVE, 'block', className)}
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
        className={cn(CARD, card, INTERACTIVE, 'w-full', className)}
      >
        {body}
        <span id={hintId} className="sr-only">
          {text.statCard.open({ label })}
        </span>
      </button>
    );
  }
  return <div className={cn(CARD, card, className)}>{body}</div>;
}
