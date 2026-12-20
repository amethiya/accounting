import type { FollowUpListQuery, ReminderListQuery } from '@books/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import {
  getFollowUpSummary,
  getReminder,
  getReminderTemplate,
  listFollowUps,
  listReminders,
  paymentTrackingKeys,
} from '../../../shared/api/paymentTracking.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';

/** The nav badge poll (T-1727 D4): every 5 minutes and when the window regains focus. */
const SUMMARY_POLL_MS = 5 * 60_000;

/** `overdue + dueToday`, only for users holding `reports.view`; null until known (the badge shows nothing then). */
export function useFollowUpBadgeCount(): number | null {
  const companyKey = useCompanyKey();
  const allowed = usePermission('reports.view');
  const query = useQuery({
    queryKey: paymentTrackingKeys.summary(companyKey),
    queryFn: ({ signal }) => getFollowUpSummary(signal),
    enabled: allowed,
    refetchInterval: SUMMARY_POLL_MS,
    refetchOnWindowFocus: true,
    staleTime: 60_000,
    retry: false,
  });
  return query.data ? query.data.overdue + query.data.dueToday : null;
}

export function useFollowUps(query: Partial<FollowUpListQuery>, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: paymentTrackingKeys.followUps(companyKey, query),
    queryFn: ({ signal }) => listFollowUps(query, signal),
    enabled,
    placeholderData: (previous) => previous,
    retry: false,
  });
}

export function useReminders(query: Partial<ReminderListQuery>, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: paymentTrackingKeys.reminders(companyKey, query),
    queryFn: ({ signal }) => listReminders(query, signal),
    enabled,
    placeholderData: (previous) => previous,
    // A queued reminder turns Sent within seconds: poll lightly while any row on the page is still queued.
    refetchInterval: (q) => (q.state.data?.data.some((r) => r.status === 'queued') ? 3000 : false),
    retry: false,
  });
}

export function useReminderDetail(id: string | null) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: paymentTrackingKeys.reminder(companyKey, id ?? ''),
    queryFn: ({ signal }) => getReminder(id ?? '', signal),
    enabled: id !== null,
    retry: false,
  });
}

export function useReminderTemplate(locale: string, enabled = true) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: paymentTrackingKeys.template(companyKey, locale),
    queryFn: ({ signal }) => getReminderTemplate(locale, signal),
    enabled,
    retry: false,
  });
}

/** Everything payment-tracking in this company: reminders, follow-ups, the summary, and the party-row enrichments. */
export function useInvalidatePaymentTracking(): () => Promise<void> {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: paymentTrackingKeys.all(companyKey) }),
      // Party rows carry lastReminderAt / openFollowUp (T-1712 D10).
      queryClient.invalidateQueries({ queryKey: ['reports', companyKey, 'outstanding'] }),
    ]);
  };
}
