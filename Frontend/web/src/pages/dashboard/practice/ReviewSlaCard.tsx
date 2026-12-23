import type { PracticeDashboardView } from '@books/shared';
import { AlertTriangle, ClipboardCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { StatCard } from '../../../shared/ui/index.js';

interface ReviewTileProps {
  review: PracticeDashboardView['review'] | undefined;
}

/** Waiting for review: the count, with the submitted total as its hint (the amount is formatted from the server's decimal string). */
export function WaitingReviewTile({ review }: ReviewTileProps) {
  const { t } = useAppTranslation('dashboard');
  return (
    <StatCard tone="info"
      label={t('practice.dash.tiles.review.label')}
      icon={ClipboardCheck}
      description={review ? t('practice.dash.tiles.review.total', { amount: formatMoney(review.totalAmount) }) : t('practice.dash.tiles.review.hint')}
      value={review ? review.submitted : '—'}
      loading={!review}
      href="/practice/review"
      linkComponent={Link}
    />
  );
}

/** Over SLA: danger text when above zero; opens the inbox's existing over-SLA filter. */
export function OverSlaTile({ review }: ReviewTileProps) {
  const { t } = useAppTranslation('dashboard');
  const breached = review !== undefined && review.overSla > 0;
  return (
    <StatCard tone="danger"
      label={t('practice.dash.tiles.overSla.label')}
      icon={AlertTriangle}
      description={review ? t('practice.dash.tiles.overSla.slaHint', { hours: review.slaHours }) : t('practice.dash.tiles.overSla.hint')}
      value={review ? <span className={breached ? 'text-danger' : undefined}>{review.overSla}</span> : '—'}
      loading={!review}
      href="/practice/review?overSla=1"
      linkComponent={Link}
    />
  );
}
