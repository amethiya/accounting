import type { ClientHealthLevel, ClientHealthReason } from '@books/shared';
import { useCallback } from 'react';

import { useAppTranslation } from '../../../shared/i18n/index.js';

export const CLIENT_HEALTH_TONE: Record<ClientHealthLevel, 'danger' | 'warning' | 'success'> = { attention: 'danger', watch: 'warning', ok: 'success' };

/** The figures behind the reasons. `null` = the caller may not see that figure, so its reason is not shown either. */
export interface ClientHealthFigures {
  submitted: number;
  overSla: number;
  openRequests: number | null;
  overdueRequests: number | null;
  overdueTasks: number | null;
}

/** Why a client needs attention, in words. One wording for the home page and the client overview. */
export function useClientHealthReasons(): (reasons: ClientHealthReason[], figures: ClientHealthFigures) => string[] {
  const { t } = useAppTranslation('dashboard');
  return useCallback(
    (reasons, figures) => {
      const counts: Partial<Record<ClientHealthReason, number | null>> = {
        over_sla: figures.overSla,
        pending_review: figures.submitted,
        overdue_requests: figures.overdueRequests,
        open_requests: figures.openRequests,
        overdue_tasks: figures.overdueTasks,
      };
      return reasons.flatMap((reason) => {
        if (reason === 'gst_overdue' || reason === 'gst_due_soon') return [t(`practice.dash.health.reason.${reason}`)];
        const count = counts[reason];
        return count === null || count === undefined ? [] : [t(`practice.dash.health.reason.${reason}`, { count })];
      });
    },
    [t],
  );
}
