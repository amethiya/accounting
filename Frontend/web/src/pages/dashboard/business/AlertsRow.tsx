import { Clock } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { StatCard } from '../../../shared/ui/index.js';
import type { StatCardTone } from '../../../shared/ui/index.js';

interface AlertCardProps {
  label: string;
  icon: LucideIcon;
  /** `null` count means nothing to do: the card shows "All clear" in the success tone (still a link). */
  count: number;
  value: ReactNode;
  hint: string;
  to: string | null;
  tone?: StatCardTone;
}

export function AlertCard({ label, icon, count, value, hint, to, tone }: AlertCardProps) {
  const { t } = useAppTranslation('dashboard');
  return (
    <StatCard
      label={label}
      icon={icon}
      description={count === 0 ? t('attention.allClearHint') : hint}
      value={count === 0 ? t('attention.allClear') : value}
      tone={count === 0 ? 'success' : tone}
      {...(to ? { href: to, linkComponent: Link } : {})}
    />
  );
}

/** Placeholder tiles while the alerts request is in flight (no layout shift). */
export function AlertsLoading(): ReactNode {
  return (
    <>
      {[0, 1].map((i) => (
        <StatCard key={i} label="" value="—" loading icon={Clock} />
      ))}
    </>
  );
}
