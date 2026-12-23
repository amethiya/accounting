import type { NotificationView } from '@books/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { getUnreadNotificationCount, listNotifications, notificationKeys, readAllNotifications } from '../../../shared/api/notifications.js';

/** The bell's count refetches this often while the tab is visible. */
export const NOTIFICATION_COUNT_REFETCH_MS = 60_000;

export function useUnreadNotificationCount() {
  return useQuery({
    queryKey: notificationKeys.unreadCount,
    queryFn: ({ signal }) => getUnreadNotificationCount(signal),
    staleTime: 10_000,
    refetchOnWindowFocus: true,
    refetchInterval: NOTIFICATION_COUNT_REFETCH_MS,
    refetchIntervalInBackground: false,
    retry: false,
  });
}

/** The user's alerts, newest first; "Load more" fetches the next page. */
export function useNotifications(params: { unread: boolean; pageSize: number }) {
  const query = useInfiniteQuery({
    queryKey: notificationKeys.list(params.unread, params.pageSize),
    queryFn: ({ pageParam, signal }) => listNotifications({ page: pageParam, ...params }, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    staleTime: 0,
    retry: false,
  });
  // A new alert shifts the offset pages by one, so the same row can arrive twice: keep the first.
  const rows = useMemo<NotificationView[]>(() => [...new Map((query.data?.pages.flatMap((p) => p.data) ?? []).map((row) => [row.id, row])).values()], [query.data]);
  return { ...query, rows };
}

export function useReadAllNotifications() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: readAllNotifications,
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}
