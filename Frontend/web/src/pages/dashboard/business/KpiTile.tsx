import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { absMoney, compareMoney, formatMoney, formatPercent } from '../../../shared/lib/money.js';
import { StatCard } from '../../../shared/ui/index.js';
import type { StatCardBar, StatCardTrend } from '../../../shared/ui/index.js';

export type ChangeTone = 'sales' | 'neutral';

export interface KpiPart {
  label: string;
  /** Decimal string; may be negative (an overdrawn account). */
  amount: string;
}

/** Whole rupees read faster at this size, so paise show only when there are any. */
const figure = (amount: string) => formatMoney(amount).replace(/\.00$/, '');

/** `Number()` sizes the bars only; every amount is printed from its decimal string. A small part still shows a sliver. */
function barsOf(parts: KpiPart[]): StatCardBar[] {
  const sizes = parts.map((part) => Math.abs(Number(part.amount)));
  const largest = Math.max(...sizes);
  return parts.map((part, i) => {
    const size = sizes[i] ?? 0;
    return { label: part.label, value: figure(part.amount), percent: size > 0 ? Math.max(2, (size / largest) * 100) : 0 };
  });
}

export interface KpiTileProps {
  label: string;
  icon: LucideIcon;
  /** The figure, as a decimal string. */
  amount: string;
  /** What it is made of: a bar for each, measured against the largest. */
  parts: KpiPart[];
  /** The name, the icon and the bars' names show at once; the amounts are grey until they arrive. */
  loading?: boolean;
  /** The server's one-decimal change; none is shown when there is no earlier figure (`null`) or no comparison (`undefined`). */
  changePct?: string | null | undefined;
  /** Sales up is good news; purchases and expenses up carry no judgement (T-2711 D3). */
  changeTone?: ChangeTone | undefined;
  compareLabel?: string | undefined;
  href?: string | null | undefined;
  /** Replaces the bars, e.g. "No sales recorded in this period". */
  hint?: string | undefined;
  footer?: ReactNode;
}

function trendOf(changePct: string, tone: ChangeTone, compareLabel: string): StatCardTrend {
  const side = compareMoney(changePct, '0');
  const direction = side > 0 ? 'up' : side < 0 ? 'down' : 'flat';
  const chipTone = tone === 'sales' ? (direction === 'up' ? 'success' : direction === 'down' ? 'danger' : 'neutral') : 'neutral';
  const sign = direction === 'up' ? '+' : direction === 'down' ? '-' : '';
  return {
    direction,
    tone: chipTone,
    label: `${sign}${formatPercent(absMoney(changePct))} ${compareLabel}`,
  };
}

/** One KPI tile on `StatCard`: the figure, its parts as bars, the change against the earlier period, and a drill-down link. */
export function KpiTile({
  label,
  icon,
  amount,
  parts,
  loading = false,
  changePct,
  changeTone = 'neutral',
  compareLabel = '',
  href,
  hint,
  footer,
}: KpiTileProps) {
  // Nothing to compare with is not worth a line.
  const known = changePct === undefined || changePct === null ? undefined : trendOf(changePct, changeTone, compareLabel);
  const trend = loading && changePct !== undefined ? trendOf('0', changeTone, compareLabel) : known;
  return (
    <StatCard
      label={label}
      icon={icon}
      value={figure(amount)}
      loading={loading}
      {...(trend ? { trend } : {})}
      {...(hint ? { description: hint } : { bars: barsOf(parts) })}
      {...(footer ? { footer } : {})}
      {...(href ? { href, linkComponent: Link } : {})}
    />
  );
}
