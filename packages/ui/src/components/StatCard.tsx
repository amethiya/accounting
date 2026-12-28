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

const TONE: Record<StatCardTone, { card: string; ink: string; tile: string }> = {
  primary: { card: 'bg-primary-subtle', ink: 'text-primary', tile: 'bg-primary text-primary-foreground' },
  info: { card: 'bg-info-subtle', ink: 'text-info', tile: 'bg-info text-info-foreground' },
  success: { card: 'bg-success-subtle', ink: 'text-success', tile: 'bg-success text-success-foreground' },
  warning: { card: 'bg-warning-subtle', ink: 'text-warning', tile: 'bg-warning text-warning-foreground' },
  danger: { card: 'bg-danger-subtle', ink: 'text-danger', tile: 'bg-danger text-danger-foreground' },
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
  'rounded-lg px-3.5 py-3 text-left';
const INTERACTIVE =
  'transition-shadow motion-safe:hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

/** A KPI tile: a solid icon, the label and the figure on one line; trend, description and footer below when given. */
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
  const { card, ink, tile } = TONE[calm ? 'primary' : named];
  const body = (
    <>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span aria-hidden="true" className={cn('flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md', tile)}>
          <Icon className="h-4 w-4" />
        </span>
        <span className="flex min-w-0 flex-1 basis-20 flex-wrap items-center gap-x-2">
          <span className={cn('text-base font-medium', ink)}>{label}</span>
          {status ? (
            <Badge variant="neutral" className="whitespace-nowrap">
              {status}
            </Badge>
          ) : null}
        </span>
        {loading ? (
          <Skeleton className="ml-auto h-6 w-20" />
        ) : (
          <p className={cn('ml-auto min-w-0 break-words text-right text-lg font-bold tabular-nums', ink)}>{value}</p>
        )}
      </div>
      {(trend && !loading) || description || footer ? (
        <div className="mt-1.5 flex flex-col gap-1">
          {trend && TrendIcon && !loading ? (
            <p className={cn('flex items-center gap-1 text-sm font-medium', TREND_TONE[trend.tone])}>
              <TrendIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
              {trend.label}
            </p>
          ) : null}
          {description ? <p className="text-sm text-text-muted">{description}</p> : null}
          {footer ? <div className="border-t border-border pt-2 text-sm text-text-muted">{footer}</div> : null}
        </div>
      ) : null}
    </>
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
