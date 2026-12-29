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

/** One part of the figure, drawn as a bar under it. */
export interface StatCardBar {
  label: string;
  value: ReactNode;
  /** Length of the bar, 0 to 100. */
  percent: number;
}

/**
 * What the figure means: money in (`success`), waiting (`info`), needs a look (`warning`), late (`danger`).
 * `plum`, `rust` and `olive` carry no judgement: they tell cards of one row apart (purchases, expenses, payables).
 */
export type StatCardTone = 'primary' | 'info' | 'success' | 'warning' | 'danger' | 'plum' | 'rust' | 'olive';

/** `stat-card` paints the card from its tone: fill, edge, soft shadow and `--stat-ink` (the Tailwind preset in `packages/theme`). */
const TONE: Record<StatCardTone, string> = {
  primary: 'stat-primary',
  info: 'stat-info',
  success: 'stat-success',
  warning: 'stat-warning',
  danger: 'stat-danger',
  plum: 'stat-plum',
  rust: 'stat-rust',
  olive: 'stat-olive',
};

/** The tone of a card that names none: the same sign has the same colour on every screen. */
const ICON_TONE = new Map<LucideIcon, StatCardTone>([
  [TrendingUp, 'success'],
  [Landmark, 'info'],
  [HandCoins, 'warning'],
  [Clock, 'info'],
  [Hourglass, 'info'],
  [ShoppingCart, 'plum'],
  [ReceiptText, 'rust'],
  [Wallet, 'olive'],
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
  /** What the figure is made of, two or three parts. */
  bars?: StatCardBar[] | undefined;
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

const CARD = 'stat-card flex min-w-0 flex-col gap-2.5 rounded-xl border p-4 text-left sm:p-5';
const INTERACTIVE =
  'transition-transform motion-safe:hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

/** A KPI tile (B5): label and icon, the large figure, then its parts as bars, the trend, a line of text and a footer when given. */
export function StatCard({
  label,
  value,
  icon: Icon = ChartNoAxesColumn,
  tone,
  description,
  status,
  trend,
  bars,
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
  const tint = TONE[calm ? 'primary' : named];
  const body = (
    <>
      <div className="flex items-start justify-between gap-2 text-[color:var(--stat-ink)]">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-lg font-bold">{label}</span>
          {status ? (
            <Badge variant="neutral" className="whitespace-nowrap">
              {status}
            </Badge>
          ) : null}
        </span>
        <Icon aria-hidden="true" className="h-6 w-6 shrink-0" />
      </div>
      {/* The figure is sized by the card, so a long amount still fits a narrow one. */}
      <div className="w-full [container-type:inline-size]">
        {loading ? (
          <Skeleton className="h-9 w-32" />
        ) : (
          <p className="break-words text-[length:clamp(1.25rem,13cqw,2.125rem)] font-extrabold leading-tight tracking-tight tabular-nums text-[color:var(--stat-ink)]">{value}</p>
        )}
      </div>
      {bars ? (
        <dl className="mt-1 flex flex-col gap-3">
          {bars.map((bar) => (
            <div key={bar.label} className="flex flex-col gap-1.5">
              <div className="flex flex-wrap justify-between gap-x-2 text-sm text-text">
                <dt>{bar.label}</dt>
                <dd className="font-semibold tabular-nums">{loading ? <Skeleton className="h-4 w-16" /> : bar.value}</dd>
              </div>
              <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-surface">
                {loading ? null : <div className="h-full rounded-full bg-[color:var(--stat-ink)]" style={{ width: `${Math.max(0, Math.min(100, bar.percent))}%` }} />}
              </div>
            </div>
          ))}
        </dl>
      ) : null}
      {trend && loading ? <Skeleton className="h-4 w-32 max-w-full" /> : null}
      {trend && TrendIcon && !loading ? (
        <p className={cn('flex items-center gap-1 text-sm font-medium', TREND_TONE[trend.tone])}>
          <TrendIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
          {trend.label}
        </p>
      ) : null}
      {description ? <p className="text-sm text-text-muted">{description}</p> : null}
      {footer ? <div className="border-t border-border pt-2 text-sm text-text-muted">{footer}</div> : null}
    </>
  );

  if (href) {
    const Link = linkComponent ?? 'a';
    const linkProps = linkComponent ? { to: href } : { href };
    return (
      <Link
        {...linkProps}
        aria-describedby={hintId}
        className={cn(CARD, tint, INTERACTIVE, className)}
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
        className={cn(CARD, tint, INTERACTIVE, 'w-full', className)}
      >
        {body}
        <span id={hintId} className="sr-only">
          {text.statCard.open({ label })}
        </span>
      </button>
    );
  }
  return (
    <div className={cn(CARD, tint, className)}>
      {body}
    </div>
  );
}
