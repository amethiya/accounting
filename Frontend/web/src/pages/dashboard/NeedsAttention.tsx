import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, FileCheck2, Undo2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

import { AlertsLoading } from './business/AlertsRow.js';
import { useAlertCards } from './business/useAlertCards.js';
import type { NavLeafId } from './homeModel.js';
import { useReviewItemCount } from '../../entities/review-item/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Button, StatCard } from '../../shared/ui/index.js';

interface CountCardProps {
  label: string;
  hint: string;
  icon: LucideIcon;
  to: string;
  count: number | null;
  isError: boolean;
  onRetry: () => void;
}

/** A clickable count. Unknown shows a skeleton; a failed load shows a small retry, never a made-up number. */
function CountCard({ label, hint, icon, to, count, isError, onRetry }: CountCardProps) {
  const { t } = useAppTranslation('dashboard');
  if (isError) {
    return (
      <div className="flex flex-col justify-center gap-2 rounded-lg border border-border bg-surface p-5 text-sm text-text-muted shadow-card">
        <span>{t('attention.loadFailed', { label })}</span>
        <Button type="button" size="sm" variant="secondary" className="self-start" onClick={onRetry}>
          {t('attention.retry')}
        </Button>
      </div>
    );
  }
  return (
    <StatCard
      label={label}
      icon={icon}
      description={hint}
      value={count === null ? '—' : count}
      loading={count === null}
      href={to}
      linkComponent={Link}
    />
  );
}

function ApprovalsCard() {
  const { t } = useAppTranslation('dashboard');
  const queryClient = useQueryClient();
  const result = useReviewItemCount({ awaiting: 'me', state: ['submitted'] });
  return (
    <CountCard
      label={t('attention.approvals.label')}
      hint={t('attention.approvals.hint')}
      icon={FileCheck2}
      to="/approvals"
      count={result.count}
      isError={result.isError}
      onRetry={() => void queryClient.invalidateQueries({ queryKey: ['review'] })}
    />
  );
}

function ReturnedCard() {
  const { t } = useAppTranslation('dashboard');
  const queryClient = useQueryClient();
  const result = useReviewItemCount({ mine: 'submitted', state: ['returned'] });
  return (
    <CountCard
      label={t('attention.returned.label')}
      hint={t('attention.returned.hint')}
      icon={Undo2}
      to="/submissions?tab=returned"
      count={result.count}
      isError={result.isError}
      onRetry={() => void queryClient.invalidateQueries({ queryKey: ['review'] })}
    />
  );
}

/**
 * The needs-attention row (T-4006 D1b, T-2712 D3). Approvals and Returned are per-user counts; every other card comes from one
 * server `alerts` request (a `null` section has no card). Each per-user card is its own component so its query runs only when the
 * user can open the target page (the nav leaf is visible: permission, mode and feature gate). The row
 * is absent when no card applies.
 */
export function NeedsAttention({ visibleLeaves }: { visibleLeaves: ReadonlySet<NavLeafId> }) {
  const { t } = useAppTranslation('dashboard');
  const alerts = useAlertCards(visibleLeaves);
  const cards = [
    visibleLeaves.has('approvals') ? <ApprovalsCard key="approvals" /> : null,
    visibleLeaves.has('submissions') ? <ReturnedCard key="returned" /> : null,
    ...alerts.cards,
  ].filter((card) => card !== null);
  if (cards.length === 0 && !alerts.isLoading && !alerts.isError) return null;
  return (
    <section aria-labelledby="home-attention" className="flex flex-col gap-3">
      <div>
        <h2 id="home-attention" className="text-lg font-semibold text-text">
          {t('attention.title')}
        </h2>
        <p className="text-sm text-text-muted">{t('attention.description')}</p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards}
        {alerts.isLoading ? <AlertsLoading /> : null}
        {alerts.isError ? (
          <CountCard label={t('attention.alerts.label')} hint="" icon={AlertTriangle} to="/" count={null} isError onRetry={alerts.retry} />
        ) : null}
      </div>
    </section>
  );
}
