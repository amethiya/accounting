import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { absMoney, compareMoney, formatPercent } from '../../../shared/lib/money.js';
import { StatCard } from '../../../shared/ui/index.js';
import type { StatCardTrend } from '../../../shared/ui/index.js';

export type ChangeTone = 'sales' | 'neutral';

export interface KpiTileProps {
  label: string;
  icon: LucideIcon;
  /** The short figure shown on the tile (`formatMoneyCompact`). */
  compact: string;
  /** The exact figure, for the tooltip and screen readers. */
  full: string;
  secondary?: string | undefined;
  /** The server's one-decimal change, `null` when there is no earlier figure, `undefined` for tiles with no comparison. */
  changePct?: string | null | undefined;
  /** Sales up is good news; purchases and expenses up carry no judgement (T-2711 D3). */
  changeTone?: ChangeTone | undefined;
  compareLabel?: string | undefined;
  href?: string | null | undefined;
  /** Replaces the secondary line, e.g. "No sales recorded in this period". */
  hint?: string | undefined;
  footer?: ReactNode;
}

function trendOf(changePct: string | null, tone: ChangeTone, compareLabel: string): StatCardTrend {
  if (changePct === null) return { direction: 'flat', tone: 'neutral', label: `— ${compareLabel}` };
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

/** One KPI tile on `StatCard`: compact figure with the exact one in `title` and screen-reader text, change chip, drill-down link. */
export function KpiTile({
  label,
  icon,
  compact,
  full,
  secondary,
  changePct,
  changeTone = 'neutral',
  compareLabel = '',
  href,
  hint,
  footer,
}: KpiTileProps) {
  const value = (
    <span title={full}>
      <span aria-hidden="true">{compact}</span>
      <span className="sr-only">{full}</span>
    </span>
  );
  const trend = changePct === undefined ? undefined : trendOf(changePct, changeTone, compareLabel);
  const description = hint ?? secondary;
  return (
    <StatCard
      label={label}
      icon={icon}
      value={value}
      {...(trend ? { trend } : {})}
      {...(description ? { description } : {})}
      {...(footer ? { footer } : {})}
      {...(href ? { href, linkComponent: Link } : {})}
    />
  );
}
