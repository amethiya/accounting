import type { PracticeDashboardView } from '@books/shared';
import { MessagesSquare } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useRequestsTranslation } from '../../../shared/i18n/index.js';
import { StatCard } from '../../../shared/ui/index.js';

const LINK = 'font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Open client requests (T-2713 D1, D4): waiting on the practice, with links to the list and the overdue ones. The server returns
 * `requests: null` without `tasks.view`; the caller then does not render this tile at all.
 */
export function PracticeRequestsCard({ requests }: { requests: NonNullable<PracticeDashboardView['requests']> | undefined }) {
  const { t } = useRequestsTranslation();
  return (
    <StatCard
      label={t('requests:practice.home.label')}
      icon={MessagesSquare}
      description={t('requests:practice.home.hint')}
      value={requests ? requests.waitingOnPractice : '—'}
      loading={!requests}
      footer={
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <Link to="/practice/requests?waitingOn=practice" className={LINK}>
            {t('requests:practice.home.viewAll')}
          </Link>
          {requests && requests.overdue > 0 ? (
            <Link to="/practice/requests?overdue=1" className="font-medium text-danger underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {t('requests:practice.home.overdue', { count: requests.overdue })}
            </Link>
          ) : null}
        </div>
      }
    />
  );
}
